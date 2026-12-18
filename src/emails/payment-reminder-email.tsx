import { Body, Container, Head, Html, Preview, Section, Text } from "react-email";

export type PaymentReminderEmailProps = {
  locale: "pl" | "en";
  customerName?: string | null;
  companyName: string;
  estimateName: string;
  estimateNumber?: string | null;
  installmentName: string;
  /** Already formatted with the currency, e.g. "1 289,00 zł". */
  amountDue: string;
  /** Already formatted, e.g. "6 czerwca 2026"; null when the payment has no due date. */
  dueDate?: string | null;
  daysOverdue?: number | null;
};

const COPY = {
  pl: {
    preview: (company: string) => `Przypomnienie o płatności od ${company}`,
    greeting: "Dzień dobry",
    intro: (installment: string, estimate: string) =>
      `uprzejmie przypominamy o płatności „${installment}” za wycenę ${estimate}.`,
    number: "Numer wyceny",
    amount: "Kwota do zapłaty",
    due: "Termin płatności",
    overdue: (days: number) =>
      days === 1 ? "minął 1 dzień temu" : `minął ${days} dni temu`,
    paidAlready: "Jeśli płatność została już zrealizowana, prosimy potraktować tę wiadomość jako nieaktualną.",
    questions: "W razie pytań wystarczy odpowiedzieć na tego maila.",
    signOff: "Pozdrawiamy,",
  },
  en: {
    preview: (company: string) => `Payment reminder from ${company}`,
    greeting: "Hello",
    intro: (installment: string, estimate: string) =>
      `this is a friendly reminder about the payment "${installment}" for the estimate ${estimate}.`,
    number: "Estimate number",
    amount: "Amount due",
    due: "Due date",
    overdue: (days: number) => (days === 1 ? "1 day ago" : `${days} days ago`),
    paidAlready: "If you have already paid, please disregard this message.",
    questions: "If you have any questions, just reply to this email.",
    signOff: "Kind regards,",
  },
} as const;

export function buildPaymentReminderSubject(
  locale: "pl" | "en",
  estimateName: string,
): string {
  return locale === "en"
    ? `Payment reminder: ${estimateName}`
    : `Przypomnienie o płatności: ${estimateName}`;
}

export function PaymentReminderEmail({
  locale,
  customerName,
  companyName,
  estimateName,
  estimateNumber,
  installmentName,
  amountDue,
  dueDate,
  daysOverdue,
}: PaymentReminderEmailProps) {
  const copy = COPY[locale];
  const greetingName = customerName?.trim() ? ` ${customerName.trim()}` : "";

  return (
    <Html>
      <Head />
      <Preview>{copy.preview(companyName)}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section>
            <Text style={paragraph}>
              {copy.greeting}
              {greetingName},
            </Text>
            <Text style={paragraph}>{copy.intro(installmentName, estimateName)}</Text>
            <Text style={summary}>
              {estimateNumber ? (
                <>
                  {copy.number}: <strong>{estimateNumber}</strong>
                  <br />
                </>
              ) : null}
              {copy.amount}: <strong>{amountDue}</strong>
              {dueDate ? (
                <>
                  <br />
                  {copy.due}: <strong>{dueDate}</strong>
                  {daysOverdue != null && daysOverdue > 0 ? ` (${copy.overdue(daysOverdue)})` : ""}
                </>
              ) : null}
            </Text>
            <Text style={paragraph}>{copy.paidAlready}</Text>
            <Text style={paragraph}>{copy.questions}</Text>
            <Text style={paragraph}>
              {copy.signOff}
              <br />
              {companyName}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const main = {
  backgroundColor: "#f6f9fc",
  fontFamily:
    '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Ubuntu,sans-serif',
};

const container = {
  backgroundColor: "#ffffff",
  margin: "0 auto",
  padding: "24px",
  marginBottom: "64px",
  borderRadius: "8px",
};

const paragraph = {
  fontSize: "16px",
  lineHeight: "26px",
  color: "#334155",
};

const summary = {
  fontSize: "16px",
  lineHeight: "26px",
  color: "#0f172a",
  backgroundColor: "#f1f5f9",
  borderRadius: "4px",
  padding: "12px 16px",
};
