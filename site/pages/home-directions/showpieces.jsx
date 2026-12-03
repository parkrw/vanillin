import { useState } from "react"
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "../../../ui/input-otp/input-otp.jsx"
import { categories } from "../../registry.js"

import "../../../ui/input-otp/input-otp.css"

export const COMPONENT_COUNT = categories.reduce((n, c) => n + Object.keys(c.entries).length, 0)

export function VerifyCode() {
  const [v, setV] = useState("")
  return (
    <div className="pg-hd-otp">
      <InputOTP maxLength={6} value={v} onChange={setV} aria-label="Verification code">
        <InputOTPGroup>
          {[0, 1, 2].map((i) => <InputOTPSlot key={i} index={i} />)}
        </InputOTPGroup>
        <InputOTPSeparator />
        <InputOTPGroup>
          {[3, 4, 5].map((i) => <InputOTPSlot key={i} index={i} />)}
        </InputOTPGroup>
      </InputOTP>
      <p className="pg-hd-caption" aria-live="polite">{v.length === 6 ? "Verified ✓" : "Paste or type any 6 digits."}</p>
    </div>
  )
}
