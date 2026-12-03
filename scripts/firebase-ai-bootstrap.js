/* Load the Firebase AI module before the user opens the assistant so the
   Ask-click handler can synchronously start on-device model initialization. */
import * as hybridAI from "./firebase-ai.js";
window.WELLCOME_HYBRID_AI = hybridAI;
window.dispatchEvent(new CustomEvent("wellcome-hybrid-ai-ready"));
