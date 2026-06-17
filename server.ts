import express from "express";
import { PrismaClient, ShowSeatStatus } from "@prisma/client";
import { createClient } from "redis";

const app = express();
const prisma = new PrismaClient();
const port = Number(process.env.PORT) || 4000;
const redis = createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
});
const lockTtlSeconds = 300;

redis.on("error", (error) => {
  console.error("Redis error:", error);
});

function getSeatLockKey(showId: string, seatId: string) {
  return `lock:${showId}:${seatId}`;
}

async function ensureRedisConnected() {
  if (!redis.isOpen) {
    await redis.connect();
  }
}

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "http://localhost:3000");
  res.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }

  next();
});

app.use(express.json());

app.get("/api/shows/:id/seats", async (req, res) => {
  try {
    await ensureRedisConnected();

    const show = await prisma.show.findUnique({
      where: { id: req.params.id },
      include: {
        movie: true,
        screen: {
          include: {
            theatre: true,
          },
        },
        showSeats: {
          include: {
            seat: true,
          },
        },
      },
    });

    if (!show) {
      res.status(404).json({ message: "Show not found" });
      return;
    }

    const lockKeys = show.showSeats.map((showSeat) =>
      getSeatLockKey(show.id, showSeat.seatId),
    );
    const lockValues = lockKeys.length > 0 ? await redis.mGet(lockKeys) : [];

    const seats = show.showSeats
      .map((showSeat, index) => {
        const hasActiveLock = Boolean(lockValues[index]);
        const status =
          showSeat.status === ShowSeatStatus.BOOKED
            ? ShowSeatStatus.BOOKED
            : hasActiveLock
              ? ShowSeatStatus.LOCKED
              : ShowSeatStatus.AVAILABLE;

        return {
          showSeatId: showSeat.id,
          seatId: showSeat.seatId,
          rowLabel: showSeat.seat.rowLabel,
          number: showSeat.seat.number,
          tier: showSeat.seat.tier,
          status,
        };
      })
      .sort((a, b) => {
        if (a.rowLabel === b.rowLabel) {
          return a.number - b.number;
        }

        return a.rowLabel.localeCompare(b.rowLabel);
      });

    res.json({
      show: {
        id: show.id,
        startsAt: show.startsAt,
        endsAt: show.endsAt,
        standardPrice: show.standardPrice,
        vipPrice: show.vipPrice,
        movie: {
          id: show.movie.id,
          title: show.movie.title,
          durationMin: show.movie.durationMin,
          language: show.movie.language,
          genre: show.movie.genre,
        },
        theatre: {
          id: show.screen.theatre.id,
          name: show.screen.theatre.name,
          city: show.screen.theatre.city,
        },
        screen: {
          id: show.screen.id,
          name: show.screen.name,
          rows: show.screen.rows,
          columns: show.screen.columns,
        },
      },
      seats,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to fetch seats" });
  }
});

app.post("/api/shows/:id/seats/lock", async (req, res) => {
  try {
    await ensureRedisConnected();

    const { userId, showSeatId } = req.body as {
      userId?: string;
      showSeatId?: string;
    };

    if (!userId || !showSeatId) {
      res.status(400).json({
        message: "userId and showSeatId are required",
      });
      return;
    }

    const showSeat = await prisma.showSeat.findUnique({
      where: { id: showSeatId },
      include: {
        seat: true,
      },
    });

    if (!showSeat || showSeat.showId !== req.params.id) {
      res.status(404).json({ message: "Show seat not found" });
      return;
    }

    if (showSeat.status === ShowSeatStatus.BOOKED) {
      res.status(409).json({ message: "Seat is already booked" });
      return;
    }

    const lockKey = getSeatLockKey(showSeat.showId, showSeat.seatId);
    const activeLockUserId = await redis.get(lockKey);

    if (activeLockUserId && activeLockUserId !== userId) {
      const ttl = await redis.ttl(lockKey);
      res.status(409).json({
        message: "Seat is temporarily locked by another user",
        status: ShowSeatStatus.LOCKED,
        expiresInSeconds: ttl,
      });
      return;
    }

    await redis.set(lockKey, userId, {
      EX: lockTtlSeconds,
    });

    res.status(201).json({
      message: "Seat locked successfully",
      status: ShowSeatStatus.LOCKED,
      showSeatId: showSeat.id,
      seatId: showSeat.seatId,
      lockedBy: userId,
      expiresInSeconds: lockTtlSeconds,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to lock seat" });
  }
});

app.post("/api/shows/:id/seats/unlock", async (req, res) => {
  try {
    await ensureRedisConnected();

    const { userId, showSeatId } = req.body as {
      userId?: string;
      showSeatId?: string;
    };

    if (!userId || !showSeatId) {
      res.status(400).json({
        message: "userId and showSeatId are required",
      });
      return;
    }

    const showSeat = await prisma.showSeat.findUnique({
      where: { id: showSeatId },
    });

    if (!showSeat || showSeat.showId !== req.params.id) {
      res.status(404).json({ message: "Show seat not found" });
      return;
    }

    const lockKey = getSeatLockKey(showSeat.showId, showSeat.seatId);
    const activeLockUserId = await redis.get(lockKey);

    if (activeLockUserId === userId) {
      await redis.del(lockKey);
    }

    res.json({
      message: "Seat unlocked successfully",
      showSeatId: showSeat.id,
      unlocked: activeLockUserId === userId,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to unlock seat" });
  }
});

app.post("/api/admin/reset", async (req, res) => {
  try {
    await ensureRedisConnected();

    await prisma.$transaction(async (tx) => {
      await tx.booking.deleteMany();
      await tx.showSeat.updateMany({
        data: {
          status: ShowSeatStatus.AVAILABLE,
        },
      });
    });

    await redis.flushAll();

    res.json({
      message: "Demo data reset successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to reset demo data" });
  }
});

app.post("/api/bookings", async (req, res) => {
  try {
    await ensureRedisConnected();

    const { userId, showSeatId } = req.body as {
      userId?: string;
      showSeatId?: string;
    };

    if (!userId || !showSeatId) {
      res.status(400).json({
        message: "userId and showSeatId are required",
      });
      return;
    }

    const booking = await prisma.$transaction(async (tx) => {
      const showSeat = await tx.showSeat.findUnique({
        where: { id: showSeatId },
        include: {
          seat: true,
          show: true,
        },
      });

      if (!showSeat) {
        throw new Error("SHOW_SEAT_NOT_FOUND");
      }

      if (showSeat.status === ShowSeatStatus.BOOKED) {
        throw new Error("SEAT_ALREADY_BOOKED");
      }

      const lockKey = getSeatLockKey(showSeat.showId, showSeat.seatId);
      const activeLockUserId = await redis.get(lockKey);

      if (activeLockUserId && activeLockUserId !== userId) {
        throw new Error("SEAT_LOCKED_BY_ANOTHER_USER");
      }

      const totalAmount =
        showSeat.seat.tier === "VIP"
          ? showSeat.show.vipPrice
          : showSeat.show.standardPrice;

      await tx.showSeat.update({
        where: { id: showSeat.id },
        data: { status: ShowSeatStatus.BOOKED },
      });

      return tx.booking.create({
        data: {
          userId,
          showId: showSeat.showId,
          showSeatId: showSeat.id,
          totalAmount,
        },
        include: {
          showSeat: {
            include: {
              seat: true,
            },
          },
        },
      });
    });

    await redis.del(
      getSeatLockKey(booking.showId, booking.showSeat.seatId),
    );

    res.status(201).json({
      message: "Seat booked successfully",
      booking,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "SHOW_SEAT_NOT_FOUND") {
        res.status(404).json({ message: "Show seat not found" });
        return;
      }

      if (error.message === "SEAT_LOCKED_BY_ANOTHER_USER") {
        res.status(409).json({
          message: "Seat is temporarily locked by another user",
        });
        return;
      }

      if (error.message === "SEAT_ALREADY_BOOKED") {
        res.status(409).json({ message: "Seat is already booked" });
        return;
      }
    }

    console.error(error);
    res.status(500).json({ message: "Failed to create booking" });
  }
});

app.listen(port, () => {
  console.log(`API server running on http://localhost:${port}`);
});
