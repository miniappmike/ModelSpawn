import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { CONTACT_EMAIL, DISCORD_URL, GET_KEY_PATH } from "@/lib/links";
import { dollars, FREE_CREDITS, PRO } from "@/lib/plans";
import { GENERATION_RETENTION_HOURS } from "@/lib/retention";

/** The landing page's questions and answers, in groups. Add, reword or remove entries here and the page follows. */
export interface Faq {
  q: string;
  a: React.ReactNode;
}

const LINK = "font-semibold text-white underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white";
const A = ({ href, children }: { href: string; children: React.ReactNode }) =>
  href.startsWith("/") ? (
    <Link href={href} className={LINK}>{children}</Link>
  ) : (
    <a href={href} className={LINK} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{children}</a>
  );
/** The tip itself, in an on-brand highlighted badge on its own line under the plain answer. */
const ProTip = ({ children }: { children: React.ReactNode }) => (
  <span className="mt-3 flex items-start gap-2.5 rounded-xl bg-gradient-to-r from-[#e8265e] to-[#ff5c8a] px-3.5 py-2.5 text-sm font-semibold leading-snug text-white shadow-[0_8px_20px_-10px_rgb(232_38_94/0.9)]">
    <Lightbulb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
    <span>{children}</span>
  </span>
);
const Email = () => <A href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</A>;
const KeyGuide = ({ children = "API key guide" }: { children?: React.ReactNode }) => <A href={GET_KEY_PATH}>{children}</A>;

export const FAQ_GROUPS: { title: string; items: Faq[] }[] = [
  {
    title: "Getting started",
    items: [
      {
        q: "What is ModelSpawn?",
        a: "A creation suite for AI models and influencers. You create a model once, bring one you already run, or buy a one-of-one from the marketplace. ModelSpawn keeps her face and body the same in every picture: it writes the prompts and locks her identity into them.",
      },
      {
        q: "I've never made an AI model. How long until my first picture?",
        a: (
          <>
            Five minutes or less. All you need to start is a face photo. We recommend <A href="https://www.midjourney.com">Midjourney</A> (every face is AI),{" "}
            <A href="https://thispersonnotexist.org">This Person Does Not Exist</A> (free), <A href="https://gemini.google.com">Gemini</A> or{" "}
            <A href="https://chatgpt.com">ChatGPT</A> (free generation), or our own <A href="/art-to-real">Art to Real tool</A>, which turns an artwork into a real-looking influencer.
          </>
        ),
      },
      {
        q: `What do the ${FREE_CREDITS} free tokens get me?`,
        a: "Enough to run the creation wizard, build your model's profile, and see her in her first image.",
      },
      {
        q: "Do I need to know how to write prompts?",
        a: "No. That is the part we built it to take off your hands. Add a photo you like or describe what you want in your own words, and the prompt is written for you.",
      },
      {
        q: "Does it work on a phone?",
        a: (
          <>
            Yes, ModelSpawn has a fully working mobile layout.<ProTip>Add the site to your home screen and it opens like an app.</ProTip>
          </>
        ),
      },
      {
        q: "Can I make video?",
        a: "Images only for now. Video is planned, and it is a simple addition to the platform once early access is over.",
      },
    ],
  },
  {
    title: "Your model and your pictures",
    items: [
      {
        q: "Who owns my model and the images?",
        a: "You do. Every model and image is yours, whether you created her or bought her.",
      },
      {
        q: "Can I base a model on a real person, or on myself?",
        a: (
          <>
            Never a real person unless you have their consent; see our <A href="/terms">Terms</A>. You can absolutely make your own twin.
          </>
        ),
      },
      {
        q: "Can I make adult content?",
        a: (
          <>
            That depends on the image model you use, and you would have to find out. We add no filters of our own, and API keys to certain models allow it. See our <KeyGuide />.
          </>
        ),
      },
      {
        q: "How many models can I run?",
        a: "As many as you like on Pro, whether that is one persona or an agency's whole roster. The free plan includes one.",
      },
      {
        q: "Which image generators do the prompts work with?",
        a: "Any of them will generate from our prompts. They are optimized for Seedream by ByteDance, GPT Image and Nano Banana. Before building our own platform we worked exclusively on Wavespeed and Higgsfield, through 2025.",
      },
      {
        q: "What do I get when I buy a model from the marketplace?",
        a: (
          <>
            Each persona is exclusive: she is sold once, to one owner. You get her full-size face and body sheets, all of her reference photos and her written profile, yours to post, train with elsewhere or take off the platform entirely.<ProTip>Use Vibes or Photoshoot to fill her feed fast with new shots of her.</ProTip>
          </>
        ),
      },
    ],
  },
  {
    title: "Privacy",
    items: [
      {
        q: "Who can see my models and pictures?",
        a: "Only you can see your pictures. On our side we see account details such as your model's ID, never her images. Delete a model or your account and its pictures and models are deleted from our servers too.",
      },
      {
        q: "How long are my images kept? Can I download them?",
        a: `Generated images are stored for ${GENERATION_RETENTION_HOURS} hours, and you can download anything you make. Save the ones you want to keep.`,
      },
    ],
  },
  {
    title: "Plans and payment",
    items: [
      {
        q: "Is it free to try?",
        a: `Yes. Every new account gets ${FREE_CREDITS} tokens and one model, with no payment details asked for. Pro is ${dollars(PRO.priceCents)} for ${PRO.days} days when you want more (${PRO.stars} Stars in Telegram, where the price of Stars varies a little by device and region).`,
      },
      {
        q: "How do I pay? Do you need my card?",
        a: "We never ask for or store card details. You pay with Telegram Stars or with crypto, for either Pro or a pack of tokens. Bought tokens never expire.",
      },
      {
        q: "I don't use Telegram or crypto. Is there another way?",
        a: (
          <>
            Email <Email /> and we will sort out an alternative. We keep payments this way for your security and anonymity; card support is on the table for the future.
          </>
        ),
      },
      {
        q: "Does Pro renew automatically? What happens if I stop?",
        a: "Paid through Telegram, Pro renews automatically until you cancel it there. Paid with crypto, you renew it yourself. Either way you keep your model and every image you downloaded after your subscription ends.",
      },
      {
        q: "What is \"bring your own key\"?",
        a: (
          <>
            You bring your own generation power and blend it with our prompt writing. On Pro you add your own API keys: text keys work with any provider that takes OpenAI-style requests, and image keys work with SpicyAPI for now. Images made on your own key cost no tokens. Our <KeyGuide /> walks you through it step by step.
          </>
        ),
      },
      {
        q: "What if a generation fails?",
        a: "The tokens for it come straight back to your balance. Purchases themselves are not refundable.",
      },
      {
        q: "Who can use ModelSpawn?",
        a: "Adults only. You confirm you are 18 or older when you sign up.",
      },
    ],
  },
  {
    title: "Support and community",
    items: [
      {
        q: "How do I reach support?",
        a: (
          <>
            Email <Email />. We always reply within 24 hours, and usually within a few.
          </>
        ),
      },
      {
        q: "You say \"build with us\". How do I ask for a feature?",
        a: (
          <>
            Join <A href={DISCORD_URL}>our Discord</A>, or email <Email />. It is early days, so requests really do shape what gets built next.
          </>
        ),
      },
    ],
  },
];
