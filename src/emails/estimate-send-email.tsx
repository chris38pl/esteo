import { Body, Container, Head, Html, Preview, Section, Text } from "react-email";

import type { DiscountDocumentSummary } from "@/features/estimates/lib/discount-document-summary";

export type EstimateSendEmailProps = {
  estimateName: string;
  customerName?: string | null;
  companyName: string;
  estimateNumber?: string | null;
  generatedAt: string;
  /** The contractor's own words, shown under the greeting as written (line breaks kept). */
  message?: string | null;
  /** Set only when the version has a discount; without one the email shows no prices. */
  discount?: DiscountDocumentSummary | null;
};

export function EstimateSendEmail({
  estimateName,
  customerName,
  companyName,
  estimateNumber,
  generatedAt,
  message,
  discount,
}: EstimateSendEmailProps) {
  const greetingName = customerName?.trim() ? customerName.trim() : "";
  const messageLines = message?.trim() ? message.trim().split(/\r?\n/) : [];

  return (
    <Html>
      <Head />
      <Preview>
        {estimateName} - wycena od {companyName}
      </Preview>
      <Body style={main}>
        <Container style={container}>
          <Section>
            <Text style={paragraph}>Dzień dobry{greetingName ? ` ${greetingName}` : ""},</Text>
            {messageLines.length > 0 ? (
              <Text style={messageStyle}>
                {messageLines.map((line, index) => (
                  <span key={index}>
                    {index > 0 ? <br /> : null}
                    {line}
                  </span>
                ))}
              </Text>
            ) : null}
            <Text style={paragraph}>
              Przygotowaliśmy dla Państwa wycenę: <strong>{estimateName}</strong>.
            </Text>
            {estimateNumber ? (
              <Text style={paragraph}>
                Numer wyceny: <strong>{estimateNumber}</strong>
              </Text>
            ) : null}
            <Text style={paragraph}>Data wygenerowania: {generatedAt}</Text>
            {discount ? (
              <Text style={paragraph}>
                Cena przed rabatem: {discount.grossBeforeDiscount} brutto
                <br />
                {discount.label}: {discount.amount}
                <br />
                Cena po rabacie: <strong>{discount.totalGross} brutto</strong>
              </Text>
            ) : null}
            <Text style={paragraph}>
              W załączeniu przesyłamy dokument PDF z pełną treścią wyceny.
            </Text>
            <Text style={paragraph}>W razie pytań pozostajemy do dyspozycji.</Text>
            <Text style={paragraph}>
              Pozdrawiamy,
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

const messageStyle = {
  fontSize: "16px",
  lineHeight: "26px",
  color: "#0f172a",
  backgroundColor: "#f1f5f9",
  borderLeft: "3px solid #94a3b8",
  borderRadius: "4px",
  padding: "12px 16px",
};

const paragraph = {
  fontSize: "16px",
  lineHeight: "26px",
  color: "#334155",
};
