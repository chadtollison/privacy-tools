// Fictional support conversations. Every person, card and number here is made up:
// phones are in the 555-01xx fiction range and cards are published test numbers.
//
// Each replay is a recorded answer, written the way the AI answered the masked
// message. {{value}} marks a private detail: when the replay plays it becomes the
// placeholder the detector gave that value, exactly what a live model would have
// seen and written back.

export const SCENARIOS = [
  {
    id: 'refund',
    tag: 'Retail',
    title: 'Charged twice',
    company: 'Northwind Outfitters, an online clothing store',
    message: "Hi, I'm Maria Lopez. I was charged twice for order A-48213 on my card 4111 1111 1111 1111. My email is maria.lopez@lopezdesign.co and my phone is 312-555-0147. Can you refund the duplicate?",
    replay: "Hi {{Maria Lopez}},\n\nI'm sorry about the double charge on order A-48213. I've refunded the duplicate payment to your card {{4111 1111 1111 1111}}. It usually shows up in 3 to 5 business days.\n\nA confirmation is on its way to {{maria.lopez@lopezdesign.co}}. If it hasn't arrived by Friday, reply here and we'll call you at {{312-555-0147}}.\n\nThanks for your patience!",
  },
  {
    id: 'address',
    tag: 'Insurance',
    title: 'New address',
    company: 'Harborline Insurance',
    message: 'This is Daniel Okafor. My date of birth is 04/12/1985 and my SSN is 123-45-6789. My new address is 1458 Maple Avenue, Springfield, IL 62704. Please update my policy and email the confirmation to daniel.okafor@shopmail.com.',
    replay: "Thank you, {{Daniel Okafor}}. I've matched your policy using the date of birth {{04/12/1985}} and the SSN on file, so you won't need to send {{123-45-6789}} again.\n\nYour mailing address is now {{1458 Maple Avenue, Springfield, IL 62704}}. Your premium stays the same for this move. A confirmation will go to {{daniel.okafor@shopmail.com}} within the hour.\n\nWelcome to the new place!",
  },
  {
    id: 'locked',
    tag: 'IT help desk',
    title: 'Locked out',
    company: 'the Acme Corp IT help desk',
    message: "I'm Priya Raman (priya.raman@acme.io). I'm locked out after too many tries from 10.0.4.17. My temporary password was Tr0ub4dor&3. Can you reset it and text me at (415) 555-0198?",
    replay: "Hi {{Priya Raman}}, I've unlocked your account. The lockout came from repeated attempts at {{10.0.4.17}}, which matches your office network, so nothing looks suspicious.\n\nOne thing first: please never share a password, even a temporary one. I've expired {{Tr0ub4dor&3}} so it can't be used again.\n\nA reset link is on its way to {{priya.raman@acme.io}}, and I've texted a one-time code to {{(415) 555-0198}}. Both expire in 15 minutes.",
  },
  {
    id: 'pharmacy',
    tag: 'Pharmacy',
    title: 'Refill pickup',
    company: 'Riverside Pharmacy',
    message: 'Patient Aisha Patel, DOB 07/22/1990, called from 617-555-0123 about her refill. Her daughter Leila Patel will pick it up on Friday. Draft a short reply confirming the pickup.',
    replay: "Hi {{Aisha Patel}},\n\nThanks for calling. Your refill will be ready on Friday, and we've noted that {{Leila Patel}} will pick it up. Please ask her to bring a photo ID; we'll confirm your date of birth ({{07/22/1990}}) at the counter.\n\nIf anything changes, call us back or we'll reach you at {{617-555-0123}}.\n\nRiverside Pharmacy",
  },
];

// The instructions every live model gets. They hold no personal data.
export const systemPrompt = (company) =>
  `You are a friendly customer support agent for ${company}. Before the customer's message reached you, a privacy filter replaced personal details with placeholders such as <NAME_1>, <EMAIL_1> or <CARD_NUMBER_1>. Write each placeholder exactly as it appears wherever you would use that detail; the customer's own software puts the real values back. Never guess, invent or ask for the real values. Reply in plain text, under 120 words.`;

// The in-browser model is small (0.5B). Left to the general prompt it refused
// ("privacy concerns"), wrote "[Customer Name]" or echoed the message back. Plain
// rules and one worked example keep it on task. The example goes in the request
// panel like everything else the model is handed.
export const localPrompt = (company) =>
  `You are a helpful support agent for ${company}. You CAN help with refunds, orders, addresses, accounts and prescriptions. Words in angle brackets, like <NAME_1> or <EMAIL_1>, are the customer's real details, hidden for privacy. They are normal: copy them exactly as written, for example "Hi <NAME_1>,". Never refuse because of them, never write [Customer Name], and never make up new ones. Do not repeat the customer's message. Reply in under 90 words.`;
export const LOCAL_EXAMPLE = [
  { role: 'user', content: 'Hi, this is <NAME_1>. Please change my account email to <EMAIL_1>.' },
  { role: 'assistant', content: 'Hi <NAME_1>, done! Your account email is now <EMAIL_1>, and a confirmation is on its way there. Is there anything else I can help with?' },
];
