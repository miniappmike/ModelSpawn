"use client";

import { CheckoutButton } from "@/components/checkout-button";
import { formatPrice } from "@/lib/marketplace/view";
import { PERSONA_HOLD_MINUTES, personaStars } from "@/lib/plans";
import { splitName } from "@/lib/marketplace/slug";

/**
 * A persona's Buy button (her page and the dashboard's trending card): the shared `CheckoutButton` with her 15-minute
 * hold. "Buy Nova · $149" on her page from the small breakpoint up; "Buy $149" on phones (the button shares the row
 * with three round buttons); "Buy for $149" on the small glowing one.
 *
 * `look`: "pill" is the big pink button on her page (the list opens in place on desktop); "glow" is the small glowing
 * one on the trending card (a dialog, since the card clips its contents). Phones always get a bottom sheet.
 */
export function PersonaCheckout({
  listingId,
  name,
  priceCents,
  signedIn,
  look = "pill",
  inline = look === "pill",
  className,
  buttonClassName,
  label: labelOverride,
}: {
  listingId: string;
  name: string;
  priceCents: number;
  signedIn: boolean;
  look?: "glow" | "pill";
  inline?: boolean;
  className?: string;
  buttonClassName?: string;
  /** Other button text (her deck's locked card has room for "Buy Nova · $149" even on phones). */
  label?: React.ReactNode;
}) {
  const price = formatPrice(priceCents);
  const label =
    labelOverride ??
    (look === "pill" ? (
      <>
        <span className="sm:hidden">Buy {price}</span>
        <span className="max-sm:hidden">Buy {splitName(name)[0]} · {price}</span>
      </>
    ) : (
      <>Buy for {price}</>
    ));
  return (
    <CheckoutButton
      input={{ kind: "persona", listingId }}
      priceCents={priceCents}
      stars={personaStars(priceCents)}
      title={`Buy ${name}`}
      subtitle={`One of a kind · ${price}`}
      note={`Held for you · ${PERSONA_HOLD_MINUTES} min`}
      label={label}
      ariaLabel={`Buy ${name} for ${price}`}
      look={look}
      inline={inline}
      hold={{ listingId, name }}
      success={{ title: `${name} is yours`, body: "Her full sheets, reference photos and profile are now on your Characters page.", href: "/characters?bought=1", hrefLabel: "Open Characters" }}
      signInHref={signedIn ? undefined : `/login?next=${encodeURIComponent(`/marketplace/${listingId}`)}`}
      className={className}
      buttonClassName={buttonClassName}
    />
  );
}
