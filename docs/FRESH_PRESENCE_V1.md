# Fresh Presence v1

Status: first implementation slice

## Purpose

Fresh Presence adds non-blocking, in-app notifications ("on flow") and a typed spatial-intent contract ("in space") to Fresh Web Lite. It reuses the existing NotificationService and LayoutProvider instead of creating a second notification history or database.

## Included

- A global, non-modal overlay that subscribes to the existing notification event bus.
- A bounded queue (three visible cards), priority ordering, expiry and manual dismissal.
- Accessible polite announcements without focus capture; pointer events pass through outside the cards.
- Bounded, validated text, route, lifetime and spatial metadata before dispatch.
- Display routing: `overlay` appears only in the floating layer, `center` appears only in the notification centre, and `both` appears in both. The default is `both`.
- A discriminated spatial-anchor contract for viewport, head-relative, world-relative and object-relative intent.
- WebXR capability detection that does not request permissions or start a session.
- Explicit 2D fallback labels when no spatial renderer is active.

## Honest capability boundary

This release does not create a WebXR session, render a 3D scene, perform hit testing, create persistent world anchors, recognize objects, or draw over other Android applications. `worldAnchors` is deliberately reported as `not-probed`; a browser reporting immersive AR support does not prove that anchor APIs or hardware are available.

The current spatial anchor values are message metadata for a future XR renderer. They are not evidence that a notification is physically attached to a room or object.

## Delivery and persistence

The existing in-memory NotificationService remains the event source for this slice. Notifications are not persisted by Fresh Presence and are not guaranteed across tabs, devices, browser restarts or closed-app states. Existing notification centre, Supabase Realtime, web-push subscription and outbox code remain separate and unchanged.

No Supabase migration, production database change, service-worker change, push sender, Android native permission or new dependency is introduced.

## Safety and privacy

- Notification strings are rendered as React text, never injected as HTML.
- Title/message lengths and lifetimes are bounded.
- Routes are restricted to app-like path identifiers; unsafe and protocol-relative destinations are discarded.
- Spatial values are bounded and remain ephemeral in the in-memory event.
- No location, camera, microphone or motion permission is requested.
- The overlay does not steal focus and is dismissible.

## Verification

Run:

```sh
node --experimental-strip-types scripts/test-fresh-presence.mjs
npm run typecheck
npm run build
```

The dedicated GitHub workflow runs the same contract test, typecheck and production build on the pull request.
