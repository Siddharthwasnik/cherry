"use client";

import { useEffect, useState } from "react";
import { getSupabaseBrowserClient } from "./supabase";

export interface SessionState {
  loading: boolean;
  accessToken: string | null;
  email: string | null;
  configured: boolean;
}

export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>(() => {
    const client = getSupabaseBrowserClient();
    return {
      loading: client !== null,
      accessToken: null,
      email: null,
      configured: client !== null,
    };
  });

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      return;
    }

    let active = true;

    void client.auth.getSession().then(({ data }) => {
      if (!active) return;
      setState({
        loading: false,
        accessToken: data.session?.access_token ?? null,
        email: data.session?.user?.email ?? null,
        configured: true,
      });
    });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setState({
        loading: false,
        accessToken: session?.access_token ?? null,
        email: session?.user?.email ?? null,
        configured: true,
      });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  return state;
}
