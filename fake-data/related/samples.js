// Three fictional files that point at each other. Phones are in the 555-01xx fiction
// range and cards are published test numbers. Tickets link to customers by email
// (with one written in capitals, as real exports do) and to orders by order_id.
export const SAMPLES = {
  'customers.csv': `customer_id,full_name,email,phone,street_address,city,date_of_birth,card_number,signup_date
1001,Maria Lopez,maria.lopez@lopezdesign.co,312-555-0147,1458 Maple Avenue,Springfield,1985-04-12,4111 1111 1111 1111,2023-02-14
1002,Daniel Okafor,daniel.okafor@shopmail.com,(415) 555-0198,88 Harbor Road,Portland,1979-11-03,5500 0000 0000 0004,2023-06-01
1003,Priya Raman,priya.raman88@gmail.com,917-555-0133,2207 Cedar Lane,Austin,1992-07-22,4012 8888 8888 1881,2024-01-09
1004,Tom Becker,tbecker@fastmail.net,206-555-0172,51 Orchard Street,Seattle,1968-02-29,6011 1111 1111 1117,2024-03-30
1005,Aisha Patel,aisha.patel@outlook.com,617-555-0123,9 Linden Court,Boston,1990-09-05,5105 1051 0510 5100,2024-08-18
`,
  'orders.csv': `order_id,customer_id,order_date,shipped_on,ship_to,total
A-48213,1001,2024-05-02,2024-05-04,1458 Maple Avenue,129.90
A-48214,1002,2024-05-03,2024-05-07,88 Harbor Road,54.00
A-48220,1001,2024-06-18,2024-06-19,1458 Maple Avenue,18.50
A-48231,1003,2024-07-01,2024-07-03,2207 Cedar Lane,240.00
A-48240,1005,2024-09-12,2024-09-12,9 Linden Court,76.25
A-48244,1004,2024-10-02,,51 Orchard Street,310.00
A-48251,1002,2024-11-20,2024-11-22,88 Harbor Road,12.99
`,
  'support_tickets.csv': `ticket_id,order_id,customer_email,opened_at,closed_at,subject,body
T-9001,A-48213,maria.lopez@lopezdesign.co,2024-05-06T09:14:00Z,2024-05-06T16:40:00Z,Charged twice,"Hi, this is Maria Lopez. My card 4111 1111 1111 1111 was charged twice for this order. Call me at 312-555-0147."
T-9002,A-48214,Daniel.Okafor@shopmail.com,2024-05-09T11:02:00Z,2024-05-10T08:15:00Z,Late delivery,"Package never arrived at 88 Harbor Road. Daniel Okafor, (415) 555-0198."
T-9003,A-48231,priya.raman88@gmail.com,2024-07-05T13:30:00Z,2024-07-05T14:05:00Z,Wrong size,"Can I swap for a medium? Thanks, Priya"
T-9004,A-48244,tbecker@fastmail.net,2024-10-09T17:45:00Z,,Not shipped yet,"Order still not shipped. Please email tbecker@fastmail.net or call Tom Becker at 206-555-0172."
T-9005,A-48240,aisha.patel@outlook.com,2024-09-15T10:00:00Z,2024-09-16T09:30:00Z,Gift note,"My daughter Leila Patel will sign for it. Aisha"
`,
};
