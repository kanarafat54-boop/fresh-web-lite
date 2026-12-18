# Fresh Presence real-device validation

Status: diagnostic harness prepared for preview testing; physical-device results are not yet available.

## Route

Open `/__diagnostics/fresh-presence` on the Vercel preview or production origin.

## Test sequence

1. Open the route in a current browser on the target phone using HTTPS.
2. Read the capability report. It checks secure context, WebXR API availability, `immersive-ar` support, XR constructors, WebGL and `makeXRCompatible()`. It does not start AR or request camera access.
3. Confirm the 2D baseline card is readable.
4. If immersive AR is reported as supported, tap **Test viewer-relative AR card**. Accept the browser's camera permission only if the expected browser prompt appears and you want to run the test.
5. Confirm the card is visible while moving the phone gently. End the session with the browser's Exit AR control or the page's End AR button if visible.
6. If the device supports anchors, tap **Test temporary world anchor** and check whether the card remains fixed in the room while you move the phone. If anchors are unavailable, the app must return to the 2D fallback.
7. Review the **Local session diagnostics** list after each attempt. It records session request start/resolution/rejection, visibility changes, graphics-layer setup, reference-space setup, first frame, viewer pose, card draw, session end and (for world tests) anchor creation and anchor-pose results.
8. Copy the device report only if you choose to share it. The copied report includes the local diagnostic events. The page does not send the report or telemetry to Fresh Tech.

## Pass/fail signals

- **Capability pass:** secure context, WebXR API, immersive AR support, XRWebGLLayer, XRRigidTransform, WebGL and makeXRCompatible are all available.
- **Viewer-render pass:** the test card is visible in the AR view and responds to device movement without flicker or severe lag.
- **Anchor pass:** the world-locked card remains at the same apparent physical location while the device moves. A successful session alone is not proof that an anchor was created.
- **Cleanup pass:** after exiting, the camera/AR view closes, the page returns, and a new session can be started without stale graphics or a stuck active state.
- **Fallback pass:** unsupported browsers or devices retain the ordinary 2D experience and show a clear explanation.
- **Fail:** blank/black AR output, frozen frame, persistent camera view after exit, page crash, stuck session, or any unexpected permission request.

## Device and privacy boundaries

- No automatic AR session, analytics, telemetry, upload, background recording, microphone, location or motion-sensor request is added.
- The capability report includes the browser user-agent string locally. It is copied only after the user taps Copy device report.
- WebXR browser support is not the same as ARCore certification. Check Google's current ARCore supported-device list before assuming phone support.
- Emulators and remote browsers are not physical-device evidence. Mark results as emulator/remote when applicable.

## Local diagnostic interpretation

- `session.request.started` without `session.request.resolved`: the browser did not resolve the immersive session request; inspect the rejection/permission result.
- `session.request.resolved` without `graphics.layer.attached` or `reference-space.ready`: session startup succeeded but renderer initialization stopped during graphics or reference-space setup.
- `renderer.initialized` without `frame.first-delivered`: the session was prepared but no XR animation frame was observed.
- `frame.first-delivered` without `pose.viewer.available`: XR frames arrived but no viewer pose was returned.
- `pose.viewer.available` without `render.card-drawn`: pose data arrived but the card was not drawn; inspect the graphics path.
- For world anchors, compare `features.negotiated`, `anchor.create.started`, `anchor.create.resolved`/`anchor.create.rejected`, and `anchor.pose.available`/`anchor.pose.null`/`anchor.pose.unavailable`.
- `session.ended` includes frame and viewer-pose counts. A session that ends before frame delivery is not a viewer-render pass.

Diagnostics are local and bounded to the most recent 60 events. They do not transmit automatically; sharing requires the user to tap Copy device report.

## Evidence status

The CI suite proves code contracts, TypeScript and build behavior only. The 2026-12-18 user-reported Android 10 Chrome test showed capability APIs but both viewer-relative and world-anchor attempts only blinked while the browser stayed on the diagnostics page. Neither immersive rendering nor anchor behavior is confirmed. This harness update is intended to capture the failing stage on a repeat physical-device test.
