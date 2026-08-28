"use client";

import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { subscribeTrips, type TripEntry } from "./trips";

export function useTrips(user: User | null) {
  const [trips, setTrips] = useState<TripEntry[]>([]);

  useEffect(() => {
    if (!user) return;
    return subscribeTrips(user.uid, setTrips);
  }, [user]);

  return trips;
}
