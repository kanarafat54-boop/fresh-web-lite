// Canonical action execution endpoint. All preview, approval and execution
// requests share the same action-bound token and durable one-time nonce path.
export { POST, default } from "./action-approval.js";
