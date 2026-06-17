import { PrismaClient, SeatTier } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.booking.deleteMany();
  await prisma.showSeat.deleteMany();
  await prisma.show.deleteMany();
  await prisma.seat.deleteMany();
  await prisma.screen.deleteMany();
  await prisma.theatre.deleteMany();
  await prisma.movie.deleteMany();
  await prisma.user.deleteMany();

  const user = await prisma.user.create({
    data: {
      name: "Demo Customer",
      email: "customer@example.com",
      passwordHash: "demo-password-hash",
    },
  });

  const theatre = await prisma.theatre.create({
    data: {
      name: "BookMyShow Demo Theatre",
      city: "Mumbai",
      address: "MG Road, Mumbai",
    },
  });

  const screen = await prisma.screen.create({
    data: {
      name: "Screen 1",
      theatreId: theatre.id,
      rows: 5,
      columns: 5,
    },
  });

  const movie = await prisma.movie.create({
    data: {
      title: "Demo Movie",
      description: "A seeded movie for testing the booking flow.",
      durationMin: 135,
      language: "Hindi",
      genre: "Drama",
      posterUrl: "https://example.com/demo-movie.jpg",
    },
  });
  

  const startsAt = new Date();
  startsAt.setDate(startsAt.getDate() + 1);
  startsAt.setHours(18, 0, 0, 0);

  const endsAt = new Date(startsAt);
  endsAt.setMinutes(endsAt.getMinutes() + movie.durationMin);

  const show = await prisma.show.create({
    data: {
      movieId: movie.id,
      screenId: screen.id,
      startsAt,
      endsAt,
      standardPrice: 180,
      vipPrice: 300,
    },
  });
  const movie2 = await prisma.movie.create({
    data: {
      title: "Sci-Fi Epic",
      description: "An spectacular journey into deep space engineering.",
      durationMin: 150,
      language: "English",
      genre: "Sci-Fi",
      posterUrl: "https://example.com/scifi-movie.jpg",
    },
  });

  // Show 2: Afternoon Show for Movie 2 (Tomorrow at 2:00 PM)
  const startsAtShow2 = new Date();
  startsAtShow2.setDate(startsAtShow2.getDate() + 1);
  startsAtShow2.setHours(14, 0, 0, 0); 
  const endsAtShow2 = new Date(startsAtShow2);
  endsAtShow2.setMinutes(endsAtShow2.getMinutes() + movie2.durationMin);

  const show2 = await prisma.show.create({
    data: {
      movieId: movie2.id,
      screenId: screen.id,
      startsAt: startsAtShow2,
      endsAt: endsAtShow2,
      standardPrice: 200,
      vipPrice: 350,
    },
  });

  // Show 3: Night Show for Movie 2 (Tomorrow at 9:30 PM)
  const startsAtShow3 = new Date();
  startsAtShow3.setDate(startsAtShow3.getDate() + 1);
  startsAtShow3.setHours(21, 30, 0, 0); 
  const endsAtShow3 = new Date(startsAtShow3);
  endsAtShow3.setMinutes(endsAtShow3.getMinutes() + movie2.durationMin);

  const show3 = await prisma.show.create({
    data: {
      movieId: movie2.id,
      screenId: screen.id,
      startsAt: startsAtShow3,
      endsAt: endsAtShow3,
      standardPrice: 220,
      vipPrice: 400,
    },
  });

const rowLabels = ["A", "B", "C", "D", "E"];

  for (const rowLabel of rowLabels) {
    for (let number = 1; number <= 5; number += 1) {
      const seat = await prisma.seat.create({
        data: {
          screenId: screen.id,
          rowLabel,
          number,
          tier: rowLabel === "A" ? SeatTier.VIP : SeatTier.STANDARD,
        },
      });

      // Generate layout mapping for Show 1
      await prisma.showSeat.create({
        data: { showId: show.id, seatId: seat.id },
      });

      // Generate layout mapping for Show 2
      await prisma.showSeat.create({
        data: { showId: show2.id, seatId: seat.id },
      });

      // Generate layout mapping for Show 3
      await prisma.showSeat.create({
        data: { showId: show3.id, seatId: seat.id },
      });
    }
  }

  console.log("Seed completed successfully.");
  console.log(`Demo user id: ${user.id}`);
  console.log(`Show 1 (Demo Movie - 6:00 PM) id: ${show.id}`);
  console.log(`Show 2 (Sci-Fi Epic - 2:00 PM) id: ${show2.id}`);
  console.log(`Show 3 (Sci-Fi Epic - 9:30 PM) id: ${show3.id}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
