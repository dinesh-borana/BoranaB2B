"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, UserCheck } from "lucide-react";
import { Card, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { normalizeMobile } from "@/lib/customer-details";
import {
  lookupCustomerAction,
  type PlaceOrderState,
  type SavedDetails,
} from "./actions";

const STORAGE_KEY = "borana-customer-v1";

type Details = { name: string; mobile: string; address: string; pincode: string };
const EMPTY: Details = { name: "", mobile: "", address: "", pincode: "" };

function readDevice(): Details {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!raw || typeof raw !== "object") return EMPTY;
    const text = (v: unknown) => (typeof v === "string" ? v : "");
    return {
      name: text(raw.name),
      mobile: text(raw.mobile),
      address: text(raw.address),
      pincode: text(raw.pincode),
    };
  } catch {
    return EMPTY;
  }
}

/** Remember what was typed on this phone, for the next order. */
export function rememberCustomer(fd: FormData) {
  const get = (key: string) => fd.get(key)?.toString().trim() ?? "";
  const mobile = get("guestMobile");
  // Ordering with hidden saved details: this phone only knows the number
  const details: Details =
    fd.get("useSaved") === "1"
      ? { ...EMPTY, mobile }
      : {
          name: get("guestName"),
          mobile,
          address: get("guestAddress"),
          pincode: get("guestPincode"),
        };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(details));
  } catch {
    // ignore storage errors
  }
}

function forgetCustomer() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Rendered only once the cart has loaded in the browser, so it can read this
 * phone's saved details straight away.
 */
export function DeliveryDetails({ state }: { state: PlaceOrderState }) {
  const [device, setDevice] = useState(readDevice);
  const [form, setForm] = useState<Details>({ ...EMPTY, mobile: device.mobile });
  const [saved, setSaved] = useState<SavedDetails | null>(null);
  const [useSaved, setUseSaved] = useState(true);
  const [checking, setChecking] = useState(device.mobile.length === 10);
  const latestMobile = useRef(device.mobile);

  // Every number is checked first, this phone's own included: once the team
  // deletes a party, its old details must not fill in anywhere.
  const lookup = useCallback(async (mobile: string, own: Details) => {
    const result = await lookupCustomerAction(mobile).catch(() => null);
    // Ignore the answer if the number was changed meanwhile
    if (latestMobile.current !== mobile) return;
    setChecking(false);
    if (!result) return;

    const isOwn = mobile === own.mobile;
    if (isOwn && !result.hasAccount) {
      forgetCustomer();
      setDevice(EMPTY);
      return;
    }
    if (isOwn && own.address) {
      // Never replace what the customer has already started typing
      setForm((f) => (f.name || f.address || f.pincode ? f : own));
      return;
    }
    setSaved(result.saved);
  }, []);

  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (device.mobile.length === 10) void lookup(device.mobile, device);
  }, [device, lookup]);

  function changeMobile(raw: string) {
    const mobile = normalizeMobile(raw).slice(0, 10);
    if (mobile === form.mobile) return;
    latestMobile.current = mobile;
    setSaved(null);
    setChecking(false);

    // Leaving this phone's own number: its details belong to someone else now
    const keep = (key: "name" | "address" | "pincode") =>
      form.mobile === device.mobile && form[key] === device[key] ? "" : form[key];
    const next = {
      mobile,
      name: keep("name"),
      address: keep("address"),
      pincode: keep("pincode"),
    };
    setForm(next);

    if (mobile.length === 10) {
      setUseSaved(!next.name && !next.address && !next.pincode);
      setChecking(true);
      void lookup(mobile, device);
    }
  }

  const available = saved && state.savedUnavailable !== form.mobile ? saved : null;
  const showSaved = available !== null && useSaved;

  return (
    <Card className="animate-fade-up">
      <CardBody className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-stone-900">
          Delivery details
        </h2>
        <Input
          name="guestMobile"
          label="Mobile number"
          placeholder="10-digit mobile number"
          type="tel"
          inputMode="numeric"
          pattern="[0-9]{10}"
          title="Enter a 10-digit mobile number"
          required
          autoComplete="tel"
          value={form.mobile}
          onChange={(e) => changeMobile(e.target.value)}
          error={state.fieldErrors?.guestMobile}
          hint="Ordered before? Your saved details will fill in."
          rightAdornment={
            checking ? (
              <Loader2 className="h-4 w-4 animate-spin text-stone-400" />
            ) : null
          }
        />

        {showSaved ? (
          <div className="flex flex-col gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-3 text-sm">
            <input type="hidden" name="useSaved" value="1" />
            <p className="flex items-center gap-2 font-semibold text-emerald-800">
              <UserCheck className="h-4 w-4" /> Using your saved details
            </p>
            <div className="text-stone-700">
              <p>{available.name}</p>
              <p>
                {available.address} · {available.pincode}
              </p>
            </div>
            <p className="text-xs text-stone-500">
              Partly hidden for your privacy. We will deliver to the full address.
            </p>
            <button
              type="button"
              onClick={() => setUseSaved(false)}
              className="self-start py-1 text-sm font-medium text-brand-700"
            >
              Use a different address
            </button>
          </div>
        ) : (
          <>
            {available && (
              <button
                type="button"
                onClick={() => setUseSaved(true)}
                className="flex items-center gap-2 self-start py-1 text-sm font-medium text-brand-700"
              >
                <UserCheck className="h-4 w-4" /> Use my saved details
              </button>
            )}
            <Input
              name="guestName"
              label="Full name"
              placeholder="Your full name"
              required
              autoComplete="name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              error={state.fieldErrors?.guestName}
            />
            <Input
              name="guestAddress"
              label="Address"
              placeholder="Street, area, city"
              required
              autoComplete="street-address"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              error={state.fieldErrors?.guestAddress}
            />
            <Input
              name="guestPincode"
              label="Pincode"
              placeholder="6-digit pincode"
              type="tel"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={form.pincode}
              onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
              error={state.fieldErrors?.guestPincode}
            />
          </>
        )}
      </CardBody>
    </Card>
  );
}
