// Step-by-step audio guide (Bengali narration, one clip per step).
//
// The voice clips live in public/audio/ (generated with the spoken-audio
// skill, friendly professional Bengali voice). `target` is a CSS selector
// for the UI element the step talks about — the guide highlights it and
// smoothly scrolls it into view. There is NO popup or on-screen caption
// with the guide: audio + highlight only. `gotoStep` / `openUnit` tell the
// editor which tab / unit to show for the step.
//
// `waitForUser` — the guide PAUSES at this step when its clip ends instead
// of auto-advancing: the user is in the middle of doing something (filling
// the info form, pressing the + button, working through the other units).
// The guide moves on only when the user acts — a "পরের ধাপ" button, the +
// button, or a tab — which re-points the guide with `jumpGuideToTab` /
// `advanceGuide` (see GuideProvider). This is what keeps the editor on the
// Student Info tab while the user fills it in, instead of jumping to Unit 1.

export interface GuideStep {
  id: string;
  title: string;
  /** The exact words spoken in the clip (also shown on screen). */
  text: string;
  audio: string;
  target?: string;
  /** Editor step tab to switch to (0 তথ্য, 1 ইউনিট, 2 ডিজাইন, 3 প্রিভিউ). */
  gotoStep?: number;
  openUnit?: number;
  /** Pause here when the clip ends; wait for the user to act. */
  waitForUser?: boolean;
}

export const HOME_GUIDE_STEPS: GuideStep[] = [
  {
    id: "welcome",
    title: "স্বাগতম",
    // NOTE: the recorded clip (guide-01-welcome.mp3) still contains one
    // sentence about the old 6-digit access code ("অ্যাপটি খুলতে ৬ সংখ্যার
    // কোড লাগে…"), which was removed from the app on 2026-12-18. The clip
    // mixes that sentence with the greeting/welcome, so it is kept in the
    // sequence until it can be re-recorded; the fallback text below (read
    // aloud only if the clip fails to play) already matches the new flow.
    text: "আসসালামু আলাইকুম। বিসমিল্লাহির রাহমানির রাহিম। ইন্টারনি প্রেজেন্টেশন মেকার অ্যাপে আপনাকে স্বাগতম। আমি ধাপে ধাপে বলে দেবো, কীভাবে আপনার প্রেজেন্টেশন তৈরি করবেন। চিন্তা করবেন না, এটা খুবই সহজ।",
    audio: "/audio/guide-01-welcome.mp3",
  },
  {
    id: "account",
    title: "অ্যাকাউন্ট তৈরি করুন",
    text: "প্রথমে আপনার নাম লিখে অ্যাকাউন্ট তৈরি করুন। শুধু নাম দিলেই হবে — কোনো নম্বর লাগবে না। আগে অ্যাকাউন্ট থাকলে একই নামে আপনার আগের কাজ ফিরে পাবেন।",
    audio: "/audio/guide-02-account.mp3",
    target: '[data-guide="auth-form"]',
  },
  {
    id: "new-presentation",
    title: "নতুন প্রেজেন্টেশন",
    text: "প্রথমে উপরের সবুজ বোতামে চাপ দিন — নতুন প্রেজেন্টেশন। এতে আপনার নতুন প্রেজেন্টেশন তৈরি হবে।",
    audio: "/audio/guide-03-new-presentation.mp3",
    target: '[data-guide="new-presentation"]',
  },
];

/**
 * The guide that auto-plays right after a name account is created: the
 * welcome greeting, then straight to "new presentation" — the account step
 * is skipped because the account already exists (its form is gone).
 */
export const HOME_GUIDE_STEPS_AFTER_ACCOUNT: GuideStep[] = [
  HOME_GUIDE_STEPS[0],
  HOME_GUIDE_STEPS[2],
];

export const EDITOR_GUIDE_STEPS: GuideStep[] = [
  {
    id: "student-info",
    title: "শিক্ষার্থীর তথ্য",
    text: "এখন আপনার তথ্য লিখুন — নাম, রোল নম্বর, রেজিস্ট্রেশন নম্বর আর সেশন। এই তথ্য দিয়েই প্রচ্ছদ আর তথ্যের স্লাইড তৈরি হবে। লেখা শেষ হলে, পরের ধাপ বোতামে চাপ দিন।",
    audio: "/audio/guide-04-student-info.mp3",
    target: '[data-guide="step-info"]',
    gotoStep: 0,
    // The user is filling the form — do NOT jump to Unit 1 when the clip ends.
    waitForUser: true,
  },
  {
    id: "unit-1",
    title: "ইউনিট ১ খুলুন",
    text: "এখন দ্বিতীয় ধাপ — ইউনিট। ইউনিট এক খুলুন। মনে রাখবেন, একটা ইউনিটের ভেতরে অনেকগুলো আলাদা কাজ থাকে।",
    audio: "/audio/guide-05-unit-1.mp3",
    target: '[data-guide="unit-1"]',
    gotoStep: 1,
    openUnit: 1,
  },
  {
    id: "add-section",
    title: "প্লাস চিহ্নে চাপ দিন",
    text: "এবার প্লাস চিহ্নে চাপ দিয়ে প্রথম কাজের সেকশন যোগ করুন।",
    audio: "/audio/guide-06-add-section.mp3",
    target: '[data-guide="add-section"]',
    gotoStep: 1,
    openUnit: 1,
    // Wait here until the user presses the + button (it advances the guide).
    waitForUser: true,
  },
  {
    id: "section-title",
    title: "কাজের নাম লিখুন",
    text: "এখন লিখুন, আপনি এই ইউনিটে প্রথমে কী কাজ করেছেন। যেমন — এসএএও এর ডায়েরি ভিজিট। অথবা — এসএএও দের পাক্ষিক কর্মসূচি।",
    audio: "/audio/guide-07-section-title.mp3",
    target: '[data-guide="section-title"]',
    gotoStep: 1,
    openUnit: 1,
  },
  {
    id: "description",
    title: "বিবরণ লিখুন (যদি চান)",
    text: "চাইলে এই কাজ সম্পর্কে এক-দুই লাইন লিখতে পারেন নিচের বিবরণের ঘরে। না লিখলেও কোনো সমস্যা নেই।",
    audio: "/audio/guide-08-description.mp3",
    target: '[data-guide="section-description"]',
    gotoStep: 1,
    openUnit: 1,
  },
  {
    id: "photos",
    title: "ছবি যোগ করুন",
    text: "এবার এই কাজের ছবিগুলো যোগ করুন। ছবি বেছে নিন — একসাথে অনেকগুলো ছবি দেওয়া যাবে, আবার একটা একটা করেও দেওয়া যাবে। ছবিগুলো সুন্দর গ্রিড আকারে দেখা যাবে। কোনো ছবি ভুল হলে মুছে আবার দিতে পারবেন।",
    audio: "/audio/guide-09-photos.mp3",
    target: '[data-guide="section-photos"]',
    gotoStep: 1,
    openUnit: 1,
  },
  {
    id: "more-sections",
    title: "আরেকটি কাজ যোগ করুন",
    text: "এই ইউনিটে যদি আরও কোনো কাজ করে থাকেন, তাহলে নিচের প্লাস চিহ্নে চাপ দিয়ে আরেকটা সেকশন তৈরি করুন। সেখানে নতুন কাজের নাম লিখুন, আর তার ছবি জমা দিন।",
    audio: "/audio/guide-10-more-sections.mp3",
    target: '[data-guide="add-section"]',
    gotoStep: 1,
    openUnit: 1,
  },
  {
    id: "next-units",
    title: "বাকি ইউনিটগুলো",
    text: "এভাবে ইউনিট এক শেষ হলে ইউনিট দুই-এ একইভাবে কাজগুলো যোগ করুন। এক থেকে ষোলো নম্বর ইউনিট পর্যন্ত এভাবেই করুন। যে ইউনিটে কোনো কাজ করেননি, সেটা খালি রাখলেই হবে।",
    audio: "/audio/guide-11-next-units.mp3",
    target: '[data-guide="unit-2"]',
    gotoStep: 1,
    openUnit: 2,
    // The user is working through the other units at their own pace —
    // wait here until they move to Design / Preview.
    waitForUser: true,
  },
  {
    id: "design-preview",
    title: "ডিজাইন ও প্রিভিউ",
    text: "সব ইউনিট শেষ হলে ডিজাইন ধাপে গিয়ে পছন্দের রঙ আর প্রচ্ছদ বেছে নিন। তারপর প্রিভিউতে দেখুন আপনার প্রেজেন্টেশন কেমন দেখাচ্ছে। ডেমো ফাইল দেখতে চাইলে ডেমো ডাউনলোড বোতামে চাপ দিন।",
    audio: "/audio/guide-12-design-preview.mp3",
    target: '[data-guide="step-design"]',
    gotoStep: 2,
  },
  {
    id: "submit",
    title: "জমা দিন",
    text: "সব ঠিক থাকলে প্রিভিউর একদম নিচে জমা দিন বোতামে চাপ দিন। আপনার তথ্য সার্ভারে জমা হয়ে যাবে।",
    audio: "/audio/guide-13-submit.mp3",
    target: '[data-guide="submit"]',
    // The submit button lives at the bottom of the Preview step (step 3) —
    // the user should be on the Preview tab to check the slides first.
    gotoStep: 3,
  },
  {
    id: "whatsapp",
    title: "হোয়াটসঅ্যাপে মেসেজ পাঠান",
    text: "জমা দেওয়ার পর অ্যাডমিনের হোয়াটসঅ্যাপ নম্বরে মেসেজ পাঠান। সবুজ হোয়াটসঅ্যাপ বোতামে চাপ দিলেই আপনার নামসহ মেসেজ তৈরি হয়ে যাবে। এরপর অ্যাডমিন আপনার প্রেজেন্টেশনটি প্রফেশনালভাবে তৈরি করে হোয়াটসঅ্যাপেই পাঠিয়ে দেবেন। ধন্যবাদ।",
    audio: "/audio/guide-14-whatsapp.mp3",
    target: '[data-guide="submit"]',
    gotoStep: 3,
  },
];

/** Played once, automatically, right after a successful submit (unless muted). */
export const AFTER_SUBMIT_STEP: GuideStep = {
  id: "after-submit",
  title: "জমা হয়েছে — ফাইলটি যেভাবে পাবেন",
  text: "অভিনন্দন! আপনার তথ্য সফলভাবে জমা হয়ে গেছে। এখন প্রেজেন্টেশনটি পেতে অ্যাডমিনের হোয়াটসঅ্যাপ নম্বরে মেসেজ পাঠান। স্ক্রিনে সবুজ হোয়াটসঅ্যাপ বোতামে চাপ দিলেই আপনার নাম, রোল ও সেশনসহ মেসেজ তৈরি হয়ে যাবে। অ্যাডমিন আপনার ছবি ও তথ্য যাচাই করে প্রেজেন্টেশনটি প্রফেশনালভাবে তৈরি করে হোয়াটসঅ্যাপেই পাঠিয়ে দেবেন। ধন্যবাদ।",
  audio: "/audio/guide-15-after-submit.mp3",
  // The green WhatsApp button inside the success dialog.
  target: '[data-guide="whatsapp-button"]',
};
