import { createVercelNodeHandler } from "../../src/server/vercelNodeAdapter.js";

export const config = { maxDuration: 20 };

type CommonsPage = {
  title?: string;
  imageinfo?: Array<{
    thumburl?: string;
    url?: string;
    descriptionurl?: string;
    extmetadata?: Record<string, { value?: string }>;
  }>;
};
const json = (value: unknown, status = 200, extraHeaders: Record<string, string> = {}) => Response.json(value, { status, headers: { "cache-control": "no-store", ...extraHeaders } });
const plain = (value?: string) => (value ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim().slice(0, 500);

export async function GET(): Promise<Response> {
  return json({ error: "Method not allowed" }, 405, { Allow: "POST" });
}

export async function POST(req: Request): Promise<Response> {
  let body: { query?: unknown; limit?: unknown };
  try { body = await req.json() as typeof body; } catch { return json({ error: "Invalid JSON body" }, 400); }
  const query = typeof body.query === "string" ? body.query.trim() : "";
  if (!query) return json({ error: "query is required" }, 400);
  if (query.length > 300) return json({ error#¢'VW'’×W7B&R36†&7FW'2÷"fWvW""ÒÂC“°¢6öç7B&WVW7FVBÒG—Vöb&öG’æÆ–Ö—BÓÓÒ&çVÖ&W""bbçVÖ&W"æ—4f–æ—FR†&öG’æÆ–Ö—B’òÖF‚çG'Væ2†&öG’æÆ–Ö—B’¢#°¢6öç7BÆ–Ö—BÒÖF‚æÖ–â„ÖF‚æÖ‚‡&WVW7FVBÂ’Â#“°¢6öç7B&×2ÒæWrU$Å6V&6…&×2‡°¢7F–öã¢'VW'’"Âf÷&ÖC¢&§6öâ"ÂvVæW&F÷#¢'6V&6‚"Âw7'6V&6ƒ¢VW'’Âw7&æÖW76S¢#b"Âw7&Æ–Ö—C¢7G&–ær†Æ–Ö—B’À¢&÷¢&–ÖvV–æfò"Â–—&÷¢'W&ÇÆW‡FÖWFFF"Â–—W&Çv–GFƒ¢#cC"À¢Ò“°¢6öç7B6öçG&öÆÆW"ÒæWr&÷'D6öçG&öÆÆW"‚“°¢6öç7BF–ÖV÷WBÒ6WEF–ÖV÷WB‚‚’Óâ6öçG&öÆÆW"æ&÷'B‚’Âó“°¢G'’°¢6öç7B&W7öç6RÒv—BfWF6‚‚&‡GG3¢òö6öÖÖöç2çv–¶–ÖVF–æ÷&r÷rö’ç‡ò"²&×2çFõ7G&–ær‚’Â°¢6–væÃ¢6öçG&öÆÆW"ç6–væÂÀ¢†VFW'3¢²66WC¢&Æ–6F–öâö§6öâ"Â'W6W"ÖvVçB#¢$g&W6…vV$Æ—FRóã†‡GG3¢òög&W6‚×vV"ÖÆ—FRçfW&6VÂæ¢–ÖvR6V&6‚’"ÒÀ¢Ò“°¢–b‚&W7öç6Ræö²’&WGW&â§6öâ‡²W'&÷#¢%v–¶–ÖVF–6öÖÖöç2–ÖvR6V&6‚&WGW&æVB…EE"²&W7öç6Rç7FGW2Â&÷f–FW#¢%v–¶–ÖVF–6öÖÖöç2"ÒÂS"“°¢6öç7B–ÆöBÒv—B&W7öç6Ræ§6öâ‚’2²VW'“ó¢²vW3ó¢&V6÷&CÇ7G&–ærÂ6öÖÖöç5vSâÓ²W'&÷#ó¢²–æfóó¢7G&–ærÒÓ°¢–b‡–ÆöBæW'&÷"’&WGW&â§6öâ‡²W'&÷#¢–ÆöBæW'&÷"æ–æfòÇÂ%v–¶–ÖVF–6öÖÖöç2–ÖvR6V&6‚f–ÆVB"Â&÷f–FW#¢%v–¶–ÖVF–6öÖÖöç2"ÒÂS"“°¢6öç7B–ÖvW2Òö&¦V7BçfÇVW2‡–ÆöBçVW'“òçvW2óòµÒ’æfÆDÖ‚‡vR’Óâ°¢6öç7B–æfòÒvRæ–ÖvV–æfóòå³Ó°¢–b‚–æfóòçF‡VÖ'W&ÂÇÂ–æfòæFW67&—F–öçW&Â’&WGW&âµÓ°¢G'’°¢6öç7BF‡VÖ&æ–ÂÒæWrU$Â†–æfòçF‡VÖ'W&Â“°¢6öç7B6÷W&6RÒæWrU$Â†–æfòæFW67&—F–öçW&Â“°¢–b‡F‡VÖ&æ–Âç&÷Fö6öÂÓÒ&‡GG3¢"ÇÂF‡VÖ&æ–Âæ†÷7FæÖRÓÒ'WÆöBçv–¶–ÖVF–æ÷&r"ÇÂ6÷W&6Rç&÷Fö6öÂÓÒ&‡GG3¢"ÇÂ6÷W&6Ræ†÷7FæÖRÓÒ&6öÖÖöç2çv–¶–ÖVF–æ÷&r"’&WGW&âµÓ°¢Ò6F6‚²&WGW&âµÓ²Ð¢6öç7BÖWFÒ–æfòæW‡FÖWFFFóò·Ó°¢&WGW&â·°¢F—FÆS¢Æ–â‡vRçF—FÆSòç&WÆ6R‚õäf–ÆS¢òÂ""’ç&WÆ6R‚õòörÂ""’’ÇÂ%v–¶–ÖVF–6öÖÖöç2–ÖvR"À¢F‡VÖ&æ–ÅW&Ã¢–æfòçF‡VÖ'W&ÂÀ¢–ÖvUW&Ã¢–æfòçW&Âóò–æfòçF‡VÖ'W&ÂÀ¢6÷W&6UW&Ã¢–æfòæFW67&—F–öçW&ÂÀ¢FW67&—F–öã¢Æ–â†ÖWFä–ÖvTFW67&—F–öãòçfÇVR’ÇÂÆ–â‡vRçF—FÆR’À¢WF†÷#¢Æ–â†ÖWFä'F—7CòçfÇVR’ÇÂ$WF†÷"æ÷BÆ—7FVB"À¢Æ–6Vç6S¢Æ–â†ÖWFäÆ–6Vç6U6†÷'DæÖSòçfÇVR’ÇÂ$Æ–6Vç6RFWF–Ç2öâ6÷W&6RvR"À¢&÷f–FW#¢%v–¶–ÖVF–6öÖÖöç2"À¢ÕÓ°¢Ò“°¢&WGW&â§6öâ‡²VW'’Â&÷f–FW#¢%v–¶–ÖVF–6öÖÖöç2"Â&W7VÇG3¢–ÖvW2Â&W7VÇD6÷VçC¢–ÖvW2æÆVæwF‚Â6V&6†VDC¢æWrFFR‚’çFô•4õ7G&–ær‚’Ò“°¢Ò6F6‚†W'&÷"’°¢&WGW&â§6öâ‡²W'&÷#¢W'&÷"–ç7Fæ6VöbW'&÷"bbW'&÷"ææÖRÓÓÒ$&÷'DW'&÷""ò$–ÖvR6V&6‚F–ÖVB÷WBâÆV6R&WG'’â"¢%v–¶–ÖVF–6öÖÖöç2–ÖvR6V&6‚—2FV×÷&&–Ç’Væf–Æ&ÆRâ"Â&÷f–FW#¢%v–¶–ÖVF–6öÖÖöç2"ÒÂS"“°¢Òf–æÆÇ’²6ÆV%F–ÖV÷WB‡F–ÖV÷WB“²Ð§Ð ¦W‡÷'BFVfVÇB7&VFUfW&6VÄæöFT†æFÆW"‡²tUBÂõ5BÒ“°