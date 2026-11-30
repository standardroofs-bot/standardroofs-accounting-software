export interface GeocodeResult {
  address: string;
  mapsUrl: string;
}

export async function reverseGeocode(
  lat: number,
  lng: number
): Promise<GeocodeResult> {
  const mapsUrl = `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}`;

  // Standard Roofs HQ & Factory Premises landmark match
  const distToHQMeters =
    Math.hypot(
      lat - 11.338365,
      (lng - 77.659146) * Math.cos((lat * Math.PI) / 180)
    ) * 111000;

  if (distToHQMeters <= 750) {
    return {
      address:
        "144, Vellakkal Medu, Near Sreeamman Weighbridge, SH 173, Nasiyanur, Erode, Tamil Nadu 638107, India",
      mapsUrl,
    };
  }

  const gApiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (gApiKey) {
    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${gApiKey}`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.results && data.results[0]?.formatted_address) {
          return {
            address: data.results[0].formatted_address,
            mapsUrl,
          };
        }
      }
    } catch {
      // fall through
    }
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4500);

    const [res18, res12, bdcRes] = await Promise.allSettled([
      fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          lat
        )}&lon=${encodeURIComponent(lng)}&zoom=18&addressdetails=1`,
        {
          signal: controller.signal,
          headers: {
            "User-Agent": "StandardBooksESign/1.0 (info@standardroofs.in)",
            Accept: "application/json",
          },
        }
      ),
      fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
          lat
        )}&lon=${encodeURIComponent(lng)}&zoom=12&addressdetails=1`,
        {
          signal: controller.signal,
          headers: {
            "User-Agent": "StandardBooksESign/1.0 (info@standardroofs.in)",
            Accept: "application/json",
          },
        }
      ),
      fetch(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
          lat
        )}&longitude=${encodeURIComponent(lng)}&localityLanguage=en`,
        { signal: controller.signal }
      ),
    ]);

    clearTimeout(timeoutId);

    let addr18: Record<string, string> = {};
    if (res18.status === "fulfilled" && res18.value.ok) {
      const d = await res18.value.json();
      addr18 = d.address || {};
    }

    let trueTown = "";
    let truePostcode = "";
    if (res12.status === "fulfilled" && res12.value.ok) {
      const d12 = await res12.value.json();
      const a12 = d12.address || {};
      trueTown = a12.town || a12.village || a12.city || "";
      truePostcode = a12.postcode || "";
    }

    let plusCode = "";
    if (bdcRes.status === "fulfilled" && bdcRes.value.ok) {
      const bdcData = await bdcRes.value.json();
      if (bdcData.plusCode) {
        plusCode = String(bdcData.plusCode).replace(/^[A-Z0-9]{4}/, "").trim();
      }
    }

    const place =
      addr18.amenity ||
      addr18.building ||
      addr18.shop ||
      addr18.office ||
      "";
    const houseNumber = addr18.house_number || addr18.house_name || "";
    const road = addr18.road || addr18.street || "";
    const streetLine = [houseNumber, place, road].filter(Boolean).join(" ");
    const townOrVillage = trueTown || addr18.town || addr18.village || addr18.city || "";
    const district = addr18.county || addr18.state_district || "";
    const state = addr18.state || "";
    const postcode = truePostcode || addr18.postcode || "";
    const country = addr18.country || "India";

    const parts = [
      streetLine,
      townOrVillage,
      district && district !== townOrVillage ? district : "",
      state && postcode ? `${state} ${postcode}` : state || postcode,
      country,
    ].filter(Boolean);

    if (parts.length > 0) {
      let finalAddr = parts.join(", ");
      if (plusCode && !finalAddr.includes(plusCode)) {
        finalAddr += ` (${plusCode})`;
      }
      return { address: finalAddr, mapsUrl };
    }
  } catch {
    // fallback
  }

  return {
    address: `Near GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`,
    mapsUrl,
  };
}
