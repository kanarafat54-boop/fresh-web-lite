import { useEffect, useState } from "react";
import {
  BUSINESS_CATEGORIES,
  KAMPALA_AREAS,
  loadBusinessProfile,
  profileIsComplete,
  saveBusinessProfile,
  type BusinessProfile,
} from "./businessProfile";
import { kampalaLogisticsPartners } from "./kampalaLogistics";

export default function BusinessProfilePanel() {
  const [profile, setProfile] = useState<BusinessProfile>(() => emptySafe());
  const [saved, setSaved] = useState(false);

  function emptySafe() {
    try {
      return loadBusinessProfile();
    } catch {
      return loadBusinessProfile();
    }
  }

  useEffect(() => {
    setProfile(loadBusinessProfile());
  }, []);

  function update<K extends keyof BusinessProfile>(key: K, value: BusinessProfile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
    setSaved(false);
  }

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    const next = saveBusinessProfile(profile);
    setProfile(next);
    setSaved(true);
  }

  const complete = profileIsComplete(profile);
  const logistics = kampalaLogisticsPartners.find((p) => p.id === profile.preferredLogisticsId);

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "1.5rem" }}>
      <p style={{ opacity: 0.75 }}>
        <a href="/business">← Business home</a>
      </p>
      <h1 style={{ fontSize: "1.5rem" }}>Business profile</h1>
      <p style={{ lineHeight: 1.5 }}>
        Digital presence for a Kampala business. Saved on this device for now; Supabase sync comes
        next when you are ready.
      </p>

      <form onSubmit={onSave} style={{ display: "grid", gap: "0.75rem", marginTop: "1.25rem" }}>
        <label>
          Business name *
          <input
            required
            value={profile.businessName}
            onChange={(e) => update("businessName", e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Owner / contact name
          <input
            value={profile.ownerName}
            onChange={(e) => update("ownerName", e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Category
          <select
            value={profile.category}
            onChange={(e) => update("category", e.target.value as BusinessProfile["category"])}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          >
            {BUSINESS_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          Area (Kampala)
          <select
            value={profile.area}
            onChange={(e) => update("area", e.target.value as BusinessProfile["area"])}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          >
            {KAMPALA_AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label>
          Address / landmark
          <input
            value={profile.addressNote}
            onChange={(e) => update("addressNote", e.target.value)}
            placeholder="Near Oasis Mall, opposite …"
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          WhatsApp phone
          <input
            value={profile.whatsappPhone}
            onChange={(e) => update("whatsappPhone", e.target.value)}
            placeholder="0772 123 456"
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          MTN MoMo number
          <input
            value={profile.mtnMomoNumber}
            onChange={(e) => update("mtnMomoNumber", e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Airtel Money number
          <input
            value={profile.airtelMoneyNumber}
            onChange={(e) => update("airtelMoneyNumber", e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Hours
          <input
            value={profile.hours}
            onChange={(e) => update("hours", e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Short description
          <textarea
            value={profile.shortDescription}
            onChange={(e) => update("shortDescription", e.target.value)}
            rows={3}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>
        <label>
          Preferred delivery partner
          <select
            value={profile.preferredLogisticsId}
            onChange={(e) => update("preferredLogisticsId", e.target.value)}
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          >
            {kampalaLogisticsPartners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Delivery notes
          <textarea
            value={profile.deliveryNotes}
            onChange={(e) => update("deliveryNotes", e.target.value)}
            rows={2}
            placeholder="Same-day within Ntinda; COD ok"
            style={{ display: "block", width: "100%", marginTop: 4, padding: 8 }}
          />
        </label>

        <button type="submit" style={{ padding: "0.75rem 1rem", fontWeight: 600 }}>
          Save profile
        </button>
      </form>

      {saved && (
        <p role="status" style={{ marginTop: "1rem", color: "#0a7a32" }}>
          Saved on this device{complete ? " · ready to share" : " · add name + at least one phone"}.
        </p>
      )}

      <section
        style={{
          marginTop: "2rem",
          border: "1px solid rgba(0,0,0,0.12)",
          borderRadius: 12,
          padding: "1rem",
        }}
      >
        <h2 style={{ fontSize: "1.1rem", marginTop: 0 }}>Customer preview</h2>
        <p style={{ fontSize: "1.25rem", fontWeight: 600, margin: "0.25rem 0" }}>
          {profile.businessName || "Your business name"}
        </p>
        <p style={{ margin: "0.25rem 0", opacity: 0.85 }}>
          {profile.category} · {profile.area}
        </p>
        {profile.addressNote && <p style={{ margin: "0.25rem 0" }}>{profile.addressNote}</p>}
        {profile.shortDescription && (
          <p style={{ margin: "0.75rem 0", lineHeight: 1.45 }}>{profile.shortDescription}</p>
        )}
        <p style={{ margin: "0.35rem 0" }}>Hours: {profile.hours || "—"}</p>
        <p style={{ margin: "0.35rem 0" }}>WhatsApp: {profile.whatsappPhone || "—"}</p>
        <p style={{ margin: "0.35rem 0" }}>MTN MoMo: {profile.mtnMomoNumber || "—"}</p>
        <p style={{ margin: "0.35rem 0" }}>Airtel Money: {profile.airtelMoneyNumber || "—"}</p>
        {logistics && (
          <p style={{ margin: "0.75rem 0 0", fontSize: "0.95rem", opacity: 0.85 }}>
            Delivery: {logistics.name}
            {profile.deliveryNotes ? ` — ${profile.deliveryNotes}` : ""}
          </p>
        )}
        <p style={{ marginTop: "1rem" }}>
          <a href="/business/payments">Create a payment request →</a>
        </p>
      </section>
    </main>
  );
}
