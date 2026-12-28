"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { getFirebaseAuth, useMockAuth as isMockAuth } from "@/lib/firebase/client";
import { getActiveGaClientId, getGaClientId } from "@/lib/analytics/ga-client-id";
import { hasCookieConsent, useEffectiveConsent } from "@/lib/cookie-consent/consent";
import {
  bootChannelTalkAsAnonymous,
  bootChannelTalkAsMember,
  isChannelTalkBootedAs,
  sendChannelTalkGaClientId,
  syncChannelTalkRoute,
} from "@/lib/channel-talk/client";
import { useMessengerOpen } from "@/lib/channel-talk/launcher";

/** Each try waits up to 2.5s for gtag.js; about 10s covers a slow first load. */
const GA_CLIENT_ID_TRIES = 4;

/** member-hash 요청용 Firebase ID 토큰. 가짜 로그인 모드이거나 얻지 못하면 null(해시 없이 boot). */
async function currentIdToken(): Promise<string | null> {
  if (isMockAuth()) return null;
  try {
    return (await getFirebaseAuth().currentUser?.getIdToken()) ?? null;
  } catch {
    return null;
  }
}

type ChannelTalkProps = {
  pluginKey?: string;
  gaId?: string;
};

export function ChannelTalk({ pluginKey, gaId }: ChannelTalkProps) {
  const pathname = usePathname();
  const { user, loading } = useAuth();
  // Boots run one at a time; a run whose inputs changed meanwhile is skipped by its `cancelled` flag.
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const consent = useEffectiveConsent();
  const messengerOpen = useMessengerOpen();
  const analytics = consent?.analytics === true;
  // Turns true once Marketing is allowed and the messenger is closed → same visitor boots again with tracking on.
  const trackingReady = consent?.marketing === true && !messengerOpen;

  useEffect(() => {
    if (!pluginKey || loading) return;

    const key = pluginKey;
    let cancelled = false;

    async function syncIdentity() {
      if (cancelled) return;
      // GA client id goes to the Channel profile only with Analytics consent (no _ga lookup otherwise).
      // A consent-only reboot does not wait for it: the effect below sends it.
      const lookup = hasCookieConsent("analytics") && !isChannelTalkBootedAs(user?.uid ?? null);
      const gaClientId = lookup ? await getGaClientId(gaId) : null;
      if (cancelled) return;

      if (user) {
        const idToken = await currentIdToken();
        if (cancelled) return;
        await bootChannelTalkAsMember(key, user, gaClientId, idToken);
      } else {
        await bootChannelTalkAsAnonymous(key, gaClientId);
      }
    }

    queueRef.current = queueRef.current.then(syncIdentity).catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [pluginKey, gaId, user, loading, trackingReady]);

  // Analytics consent after boot: add the GA client id as soon as GA provides it (no-op when boot already sent it).
  useEffect(() => {
    if (!pluginKey || loading || !analytics) return;
    let cancelled = false;

    async function sendGaClientId() {
      let id: string | null = null;
      for (let i = 0; i < GA_CLIENT_ID_TRIES && !id && !cancelled; i++) id = await getActiveGaClientId();
      await queueRef.current;
      if (id && !cancelled) sendChannelTalkGaClientId(id);
    }

    void sendGaClientId();

    return () => {
      cancelled = true;
    };
  }, [pluginKey, loading, user, analytics]);

  useEffect(() => {
    if (!pluginKey || loading) return;
    syncChannelTalkRoute(pathname);
  }, [pluginKey, pathname, loading]);

  useEffect(() => {
    if (!pluginKey && process.env.NODE_ENV === "development") {
      console.warn(
        "[ChannelTalk] NEXT_PUBLIC_CHANNEL_TALK_PLUGIN_KEY is missing. Add it to .env.local and restart `npm run dev`.",
      );
    }
  }, [pluginKey]);

  return null;
}
