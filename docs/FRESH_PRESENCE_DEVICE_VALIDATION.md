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
7. Copy the capability report only if you choose to share it. The diagnostic page does not send the report or telemetry to Fresh Tech.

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

## Evidence status

The existing CI suite proves code contracts, TypeScript and build behavior only. This harness is intended to collect browser capability and human-observed hardware results. No physical-device AR test has yet been completed.
