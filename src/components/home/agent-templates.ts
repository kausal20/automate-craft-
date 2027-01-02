export type AgentTemplate = {
  id: string;
  name: string;
  type: "Chat agent" | "Voice agent" | "Calling agent" | "Agent team";
  audience: string;
  job: string;
  firstLine: string;
  questions: string[];
  tools: string[];
  guardrails: string[];
  success: string;
  prompt: string;
};

export const agentTemplates: AgentTemplate[] = [
  {
    id: "sales-calling-agent",
    name: "Sales Calling Agent",
    type: "Calling agent",
    audience: "Clinics, real estate, coaching, local businesses",
    job: "Call new leads, explain the offer, and book a meeting.",
    firstLine:
      "Hi, I'm calling from [Business]. You asked about [Product]. Is this a good time for one minute?",
    questions: ["What do you need?", "When do you want it?", "What is your budget range?"],
    tools: ["Phone calling", "Calendar", "CRM / Google Sheets", "WhatsApp follow-up"],
    guardrails: ["Never lie about price", "Never promise discounts", "Stop if the user says no"],
    success: "Meeting booked, or lead marked interested / not interested.",
    prompt:
      "Make a sales calling agent for my business. It should call new leads, explain our offer in simple words, ask what they need and their budget range, and book a meeting on my calendar. If the person is angry or confused, it should stop selling and transfer to a human. It must never lie about price or promise discounts.",
  },
  {
    id: "support-chat-agent",
    name: "Support Chat Agent",
    type: "Chat agent",
    audience: "Websites, online stores, SaaS products",
    job: "Answer common questions instantly and escalate hard ones to a human.",
    firstLine: "Hi! Ask me anything about [Business] — prices, timings, or your order.",
    questions: ["What is your question?", "What is your order ID (if about an order)?"],
    tools: ["Website chat", "Help docs / FAQ", "Email or WhatsApp escalation"],
    guardrails: ["Only answer from business information", "Say 'I don't know' instead of guessing"],
    success: "Question answered, or ticket created for a human with full context.",
    prompt:
      "Make a support chat agent for my website. It should answer common questions about prices, timings, and orders using only my business information. If it does not know the answer, it should say so and create a support ticket for a human instead of guessing.",
  },
  {
    id: "appointment-booking-agent",
    name: "Appointment Booking Agent",
    type: "Voice agent",
    audience: "Clinics, salons, consultants, service businesses",
    job: "Book, reschedule, and remind customers about appointments.",
    firstLine: "Hello, this is [Business]. Would you like to book an appointment?",
    questions: ["Which service?", "Which day and time?", "Your name and phone number?"],
    tools: ["Voice / calling", "Calendar", "WhatsApp reminders"],
    guardrails: ["Never double-book a slot", "Confirm date and time before saving"],
    success: "Appointment booked and reminder scheduled.",
    prompt:
      "Make an appointment booking voice agent for my business. It should ask which service the customer wants, offer free time slots from my calendar, confirm the date and time, book it, and send a WhatsApp reminder before the appointment. It must never double-book a slot.",
  },
  {
    id: "lead-follow-up-agent",
    name: "Lead Follow-up Agent",
    type: "Chat agent",
    audience: "Agencies, startups, anyone running ads or forms",
    job: "Reply to every new lead in under a minute and qualify them.",
    firstLine: "Thanks for your interest in [Business]! What are you looking for?",
    questions: ["What do you need?", "How soon?", "Best time to talk?"],
    tools: ["WhatsApp / email", "CRM / Google Sheets", "Calendar"],
    guardrails: ["One follow-up if no reply, then stop", "No spam, no pressure"],
    success: "Lead qualified and added to CRM with notes.",
    prompt:
      "Make a lead follow-up agent. When a new lead fills my form, it should reply on WhatsApp within a minute, ask what they need and how soon, save their answers to my CRM, and offer a call booking. If they do not reply, send only one gentle follow-up, then stop.",
  },
  {
    id: "store-agent-team",
    name: "Online Store Agent Team",
    type: "Agent team",
    audience: "Online stores and D2C brands",
    job: "A team of agents that together run store support, sales, and follow-ups.",
    firstLine: "Your team: Support Agent, Sales Agent, and Follow-up Agent, working together.",
    questions: ["What do you sell?", "Where do orders come from?", "Who handles refunds?"],
    tools: ["Website chat", "WhatsApp", "Orders / CRM", "Calendar"],
    guardrails: ["Humans approve refunds", "Agents hand over with full context, never repeat questions"],
    success: "Customer helped end-to-end by the team, with humans only where needed.",
    prompt:
      "Make an agent team to run my online store: a support chat agent for order questions, a sales agent that helps customers choose products, and a follow-up agent that messages customers after delivery. They should work together as one team, hand over with full context, and ask a human before any refund.",
  },
];
