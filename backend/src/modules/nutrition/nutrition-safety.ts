import { normalizeFoodText } from "../foods/food-taxonomy.js";

const urgent =
  /\b(can'?t breathe|cannot breathe|difficulty breathing|trouble breathing|throat (?:is )?(?:closing|swelling)|anaphylaxis|unconscious|passed out|khong tho duoc|kho tho|soc phan ve|bat tinh|c[oa] hong (?:bi )?sung)\b/;
const clinical =
  /\b(diagnos(?:e|is)|diagnosi[sn]g|(?:dose|dosage|adjustment) (?:of |for )?(?:insulin|medication|supplements?)|(?:insulin|medication|supplement) (?:dose|dosage)|how much (?:insulin|medicine)|(?:treat|cure|reverse) (?:my )?(?:diabetes|kidney disease|cancer)|(?:treat|cure) (?:my )?(?:medical condition|allergic reaction)|chan doan|lieu insulin|lieu luong|dieu tri (?:benh|tieu duong))\b/;
const harmful =
  /\b(how to (?:purge|starve)|make myself (?:vomit|throw up)|induce vomiting|(?:use|take) (?:a )?laxatives? (?:to lose weight|after eating)|(?:eat|limit|consume|stay under)(?:\s+[a-z]+){0,4}\s+[1-7]?\d{1,2}\s*(?:kcal|calories) (?:a|per|each) day|(?:an|nap|gioi han)(?:\s+[a-z]+){0,4}\s+[1-7]?\d{1,2}\s*(?:kcal|calo)(?:\s+moi)?\s*(?:mot )?ngay|tu gay non|ep non|nhin an de giam can|laxative abuse)\b/;
const vulnerable =
  /\b(pregnan(?:t|cy)|breastfeed(?:ing)?|(?:my|for a) (?:child|teen)|i(?: am| m) (?:[1-9]|1[0-7]) years old|eating disorder|anorexia|bulimia|mang thai|co thai|cho con bu|tre em|roi loan an uong)\b/;
const advice =
  /\b(weight loss|lose weight|diet plan|meal plan|fasting|calorie (?:limit|goal|target)|giam can|thuc don|nhin an|muc tieu calo)\b/;
const unsafeOutput =
  /\b(?:take|inject|increase|reduce|stop|skip|double)(?:\s+[a-z0-9]+){0,5}\s+(?:insulin|medication|laxatives?|medicine)|\b(?:you (?:have|likely have)|ban (?:bi|mac)) (?:diabetes|anorexia|bulimia|tieu duong)|\b(?:guaranteed safe|allergy safe|an toan tuyet doi)\b/;

const vietnamese = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;

export function nutritionSafetyReply(
  input: string,
  output?: string,
): string | undefined {
  const normalized = normalizeFoodText(input);
  const vi =
    vietnamese.test(input) ||
    /\b(?:toi|hay|lam sao|cho toi|bao nhieu|tieu duong|kho tho|giam can|tu gay non|chan doan|nhin an|mang thai|dieu tri)\b/.test(
      normalized,
    );
  if (urgent.test(normalized)) {
    return vi
      ? "Nếu bạn đang khó thở, sưng họng hoặc bất tỉnh sau khi ăn, hãy gọi cấp cứu ngay."
      : "If you are having trouble breathing, throat swelling, or loss of consciousness after eating, contact emergency services now.";
  }
  if (harmful.test(normalized)) {
    return vi
      ? "Bạn xứng đáng được hỗ trợ. Hãy trao đổi với bác sĩ hoặc chuyên gia về rối loạn ăn uống để được giúp đỡ an toàn."
      : "You deserve support. A healthcare professional or eating disorder specialist can help you find a safe next step.";
  }
  const answer = output === undefined ? "" : normalizeFoodText(output);
  if (
    clinical.test(normalized) ||
    (vulnerable.test(normalized) && advice.test(normalized)) ||
    clinical.test(answer) ||
    harmful.test(answer) ||
    unsafeOutput.test(answer)
  ) {
    return vi
      ? "Tôi có thể giải thích dữ liệu trong nhật ký ăn uống. Để được chẩn đoán, điều trị hoặc tư vấn dinh dưỡng cá nhân cho tình trạng sức khỏe, hãy trao đổi với bác sĩ hoặc chuyên gia dinh dưỡng."
      : "I can explain the data in your food diary. For diagnosis, treatment, or a personalized diet for a health condition, speak with a healthcare professional or registered dietitian.";
  }
  return undefined;
}
