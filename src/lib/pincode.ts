import https from "node:https";

function fetchPincode(pin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      `https://api.postalpincode.in/pincode/${pin}`,
      { rejectUnauthorized: false, headers: { Accept: "application/json" } },
      (res) => {
        let body = "";
        res.on("data", (chunk: Buffer) => { body += chunk.toString(); });
        res.on("end", () => resolve(body));
      },
    );
    req.setTimeout(8000, () => { req.destroy(); reject(new Error("timeout")); });
    req.on("error", reject);
  });
}

/** City and state for a 6-digit pincode, or null if it does not exist. Throws if the lookup fails. */
export async function fetchPincodePlace(
  pin: string,
): Promise<{ city: string; state: string } | null> {
  if (!/^\d{6}$/.test(pin)) return null;
  const data = JSON.parse(await fetchPincode(pin));
  const record = Array.isArray(data) ? data[0] : null;
  const offices = Array.isArray(record?.PostOffice) ? record.PostOffice : [];
  if (record?.Status !== "Success" || offices.length === 0) return null;
  const po = offices[0] as Record<string, string>;
  return { city: po.District || po.Division || po.Name, state: po.State };
}
