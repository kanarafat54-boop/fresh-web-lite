# Fresh Presence Spatial Runtime v1

Status: implementation slice for review; hardware verification is separate.

## Scope

This milestone adds an opt-in WebXR immersive-AR session for spatial Fresh Presence notifications. It reuses the existing NotificationService and existing 2D overlay. AR starts only after the user presses **View in AR**; it is never started in the background.

## Implemented behavior

- Starts `immersive-ar` from the direct user gesture using the required `local` reference space and optional `anchors` feature.
- Uses a dependency-free WebGL renderer and XRWebGLLayer to draw the bounded notification title/message as a textured card.
- Renders viewport and head-relative notifications in viewer space.
- Creates an ephemeral world anchor only when the session reports the `anchors` feature and the frame exposes `createAnchor`.
- Deletes the anchor and releases WebGL resources when the session ends.
- Keeps the normal 2D overlay visible as a fallback and reports failures without blocking the app.
- Leaves object-relative messages in the 2D fallback because object recognition/tracking is not implemented.

## Explicit limitations

- World anchors exist only for the active XR session. They are not persisted or restored across sessions/devices.
- No hit testing, plane detection, object recognition, semantic scene understanding, depth occlusion, push delivery, or cross-device sync is included.
- WebXR and Anchors are limited-availability APIs and require a secure context. A successful automated build is not proof of support on a particular phone/headset.
- Real-device validation is still required on a compatible Android browser and AR-capable device. This implementation must not be described as universally supported.

## Privacy and safety

- The browser's WebXR permission flow is invoked only after an explicit user click.
- No separate getUserMedia, microphone, location, motion-sensor or geolocation permission is requested.
- No session is started automatically; session shutdown and anchor deletion are handled on end/unmount.
- No production Supabase schema/data/configuration, service worker, push sender, dependency manifest beyond a test script, or Android system-overlay permission is changed.
- Notification content is rendered to a canvas texture as text; no HTML injection is used.

## Verification

```sh
node --experimental-strip-types scripts/test-fresh-presence-spatial-runtime.mjs
node --experimental-strip-types scripts/test-fresh-presence.mjs
npm run typecheck
npm run build
```

The dedicated GitHub workflow runs these checks on pull requests. Device-level camera passthrough, tracking stability, thermals, frame pacing and anchor drift cannot be proven by CI.
