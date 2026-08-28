"use client";

import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { subscribeMyGroups, type GroupSummary } from "./groups";

export function useMyGroups(user: User | null) {
  const [groups, setGroups] = useState<GroupSummary[]>([]);

  useEffect(() => {
    if (!user) return;
    return subscribeMyGroups(user.uid, setGroups);
  }, [user]);

  return groups;
}
