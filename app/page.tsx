import type { Metadata } from "next";
import Radio from "@/components/Radio";
import { SITE } from "@/lib/site";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: SITE.name,
  url: SITE.url,
  description: SITE.description,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Any",
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function Page() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <noscript>
        <div className="message">
          <h1>{SITE.name}</h1>
          <p>{SITE.description}</p>
          <p>Turn on JavaScript to listen.</p>
        </div>
      </noscript>
      <Radio />
    </>
  );
}
