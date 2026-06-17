"use client";

import { useEffect, useMemo, useState } from "react";

const API_BASE_URL = "http://localhost:4000";
const SHOW_ID = "b6e02e06-a912-4f9d-aab6-b817aa2249d4";
const DEMO_USER_ID = "58fd4ae8-6501-4ac0-a724-e6a48ba7e59d";

type SeatStatus = "AVAILABLE" | "LOCKED" | "BOOKED";
type SeatTier = "STANDARD" | "VIP";

type Seat = {
  showSeatId: string;
  seatId: string;
  rowLabel: string;
  number: number;
  tier: SeatTier;
  status: SeatStatus;
};

type ShowResponse = {
  show: {
    id: string;
    startsAt: string;
    endsAt: string;
    standardPrice: string;
    vipPrice: string;
    movie: {
      title: string;
      durationMin: number;
      language: string;
      genre: string;
    };
    theatre: {
      name: string;
      city: string;
    };
    screen: {
      name: string;
      rows: number;
      columns: number;
    };
  };
  seats: Seat[];
};

export default function Home() {
  const [data, setData] = useState<ShowResponse | null>(null);
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [activeSeatId, setActiveSeatId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBooking, setIsBooking] = useState(false);
  const [isLocking, setIsLocking] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const reservedSeatMessage =
    "This seat is temporarily reserved by another user. Please choose a different seat!";

  async function fetchSeats() {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/shows/${SHOW_ID}/seats`);

      if (!response.ok) {
        throw new Error("Could not load seats");
      }

      const showData = (await response.json()) as ShowResponse;
      setData(showData);
    } catch (fetchError) {
      setError(
        fetchError instanceof Error
          ? fetchError.message
          : "Something went wrong while loading seats",
      );
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    fetchSeats();
  }, []);

  const selectedSeat = useMemo(
    () => data?.seats.find((seat) => seat.showSeatId === selectedSeatId) ?? null,
    [data?.seats, selectedSeatId],
  );

  async function handleBookTicket() {
    if (!selectedSeatId) {
      alert("Please select an available seat first.");
      return;
    }

    setIsBooking(true);
    setBannerMessage(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/bookings`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId: DEMO_USER_ID,
          showSeatId: selectedSeatId,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Booking failed");
      }

      alert("Ticket booked successfully!");
      setSelectedSeatId(null);
      setActiveSeatId(null);
      await fetchSeats();
    } catch (bookingError) {
      alert(
        bookingError instanceof Error
          ? bookingError.message
          : "Booking failed",
      );
    } finally {
      setIsBooking(false);
    }
  }

  async function unlockSeat(showSeatId: string) {
    await fetch(`${API_BASE_URL}/api/shows/${SHOW_ID}/seats/unlock`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        userId: DEMO_USER_ID,
        showSeatId,
      }),
    });
  }

  async function handleSeatClick(seat: Seat) {
    if (seat.showSeatId === activeSeatId) {
      setSelectedSeatId(seat.showSeatId);
      setBannerMessage(null);
      return;
    }

    if (seat.status === "LOCKED" || seat.status === "BOOKED") {
      setSelectedSeatId(null);
      setBannerMessage(reservedSeatMessage);
      return;
    }

    setIsLocking(true);
    setBannerMessage(null);

    try {
      if (activeSeatId && activeSeatId !== seat.showSeatId) {
        await unlockSeat(activeSeatId);
        setActiveSeatId(null);
        setSelectedSeatId(null);
      }

      const response = await fetch(
        `${API_BASE_URL}/api/shows/${SHOW_ID}/seats/lock`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            userId: DEMO_USER_ID,
            showSeatId: seat.showSeatId,
          }),
        },
      );

      if (!response.ok) {
        setSelectedSeatId(null);
        setBannerMessage(reservedSeatMessage);
        await fetchSeats();
        return;
      }

      setSelectedSeatId(seat.showSeatId);
      setActiveSeatId(seat.showSeatId);
      await fetchSeats();
    } catch {
      setSelectedSeatId(null);
      setBannerMessage(reservedSeatMessage);
    } finally {
      setIsLocking(false);
    }
  }

  async function handleResetDemoData() {
    setIsResetting(true);
    setBannerMessage(null);

    try {
      const response = await fetch(`${API_BASE_URL}/api/admin/reset`, {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Reset failed");
      }

      setSelectedSeatId(null);
      await fetchSeats();
    } catch {
      setBannerMessage("Reset failed. Please check the backend and try again.");
    } finally {
      setIsResetting(false);
    }
  }

  function getSeatClass(seat: Seat) {
    if (seat.status === "BOOKED") {
      return "cursor-not-allowed border-red-600 bg-red-500 text-white";
    }

    if (seat.showSeatId === selectedSeatId) {
      return "border-green-700 bg-green-500 text-white shadow-md shadow-green-200";
    }

    if (seat.status === "LOCKED") {
      return "border-amber-500 bg-amber-400 text-amber-950 hover:bg-amber-500";
    }

    return "border-slate-300 bg-slate-200 text-slate-800 hover:border-slate-500 hover:bg-slate-300";
  }

  const seatsByRow = useMemo(() => {
    const rows = new Map<string, Seat[]>();

    for (const seat of data?.seats ?? []) {
      const currentRow = rows.get(seat.rowLabel) ?? [];
      currentRow.push(seat);
      rows.set(seat.rowLabel, currentRow);
    }

    return Array.from(rows.entries()).map(([rowLabel, seats]) => ({
      rowLabel,
      seats: seats.sort((a, b) => a.number - b.number),
    }));
  }, [data?.seats]);

  return (
    <main className="min-h-screen px-4 py-8 sm:px-6 lg:px-8">
      <section className="mx-auto max-w-4xl">
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-wide text-red-600">
            BookMyShow MVP
          </p>
          <h1 className="mt-2 text-3xl font-bold text-slate-950 sm:text-4xl">
            Select Your Seat
          </h1>
        </div>

        {bannerMessage ? (
          <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 shadow-sm">
            {bannerMessage}
          </div>
        ) : null}

        {isLoading ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-slate-600">
            Loading seat layout...
          </div>
        ) : error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-red-700">
            {error}
          </div>
        ) : data ? (
          <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
            <div className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-6 border-b border-slate-200 pb-4">
                <h2 className="text-xl font-semibold text-slate-950">
                  {data.show.movie.title}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {data.show.movie.language} | {data.show.movie.genre} |{" "}
                  {data.show.movie.durationMin} mins
                </p>
                <p className="mt-2 text-sm text-slate-700">
                  {data.show.theatre.name}, {data.show.theatre.city} -{" "}
                  {data.show.screen.name}
                </p>
              </div>

              <div className="mx-auto mb-8 h-3 max-w-md rounded-b-full bg-slate-800" />
              <p className="mb-5 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
                Screen
              </p>

              <div className="space-y-3">
                {seatsByRow.map((row) => (
                  <div
                    key={row.rowLabel}
                    className="grid grid-cols-[28px_repeat(5,48px)] items-center justify-center gap-3"
                  >
                    <span className="text-sm font-semibold text-slate-500">
                      {row.rowLabel}
                    </span>
                    {row.seats.map((seat) => (
                      <button
                        key={seat.showSeatId}
                        type="button"
                        disabled={isBooking || isLocking}
                        onClick={() => handleSeatClick(seat)}
                        className={`h-12 w-12 rounded-md border text-sm font-bold transition ${getSeatClass(
                          seat,
                        )}`}
                        title={`${seat.rowLabel}${seat.number} - ${seat.tier}`}
                      >
                        {seat.number}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>

            <aside className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-950">Booking</h2>

              <div className="mt-4 space-y-3 text-sm text-slate-700">
                <div className="flex items-center justify-between">
                  <span>Selected seat</span>
                  <strong className="text-slate-950">
                    {selectedSeat
                      ? `${selectedSeat.rowLabel}${selectedSeat.number}`
                      : "None"}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Tier</span>
                  <strong className="text-slate-950">
                    {selectedSeat?.tier ?? "-"}
                  </strong>
                </div>
                <div className="flex items-center justify-between">
                  <span>Price</span>
                  <strong className="text-slate-950">
                    {selectedSeat
                      ? `Rs. ${
                          selectedSeat.tier === "VIP"
                            ? data.show.vipPrice
                            : data.show.standardPrice
                        }`
                      : "-"}
                  </strong>
                </div>
              </div>

              <button
                type="button"
                disabled={!selectedSeatId || isBooking}
                onClick={handleBookTicket}
                className="mt-6 w-full rounded-md bg-red-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {isBooking ? "Booking..." : "Book Ticket"}
              </button>

              <div className="mt-6 space-y-2 text-sm text-slate-600">
                <div className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded bg-slate-200 ring-1 ring-slate-300" />
                  Available
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded bg-green-500" />
                  Selected
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded bg-amber-400 ring-1 ring-amber-500" />
                  Locked
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-4 w-4 rounded bg-red-500" />
                  Booked
                </div>
              </div>
            </aside>
          </div>
        ) : null}

        <div className="mt-8 border-t border-slate-200 pt-5 text-center">
          <button
            type="button"
            disabled={isResetting}
            onClick={handleResetDemoData}
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-slate-400 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isResetting ? "Resetting..." : "Reset Demo Data"}
          </button>
        </div>
      </section>
    </main>
  );
}
