import { NextResponse } from "next/server";
import { fetchPincodePlace } from "@/lib/pincode";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ pin: string }> },
) {
  const { pin } = await params;

  if (!/^\d{6}$/.test(pin)) {
    return NextResponse.json({ error: "Invalid pincode" }, { status: 400 });
  }

  try {
    const place = await fetchPincodePlace(pin);
    if (place) return NextResponse.json(place);
    return NextResponse.json({ error: "Pincode not found" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "Failed to fetch" }, { status: 502 });
  }
}
