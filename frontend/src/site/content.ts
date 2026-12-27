/**
 * All the wording and photos on the public website, in one place.
 * Prices, hours, contact details and the bond come from the server settings, not from here.
 */
import gasRange from '../assets/photos/equipment/gas-range.webp';
import brattPan from '../assets/photos/equipment/bratt-pan.webp';
import floorFryer from '../assets/photos/equipment/floor-fryer.webp';
import oven from '../assets/photos/equipment/turbofan-oven.webp';
import contactGrill from '../assets/photos/equipment/contact-grill.webp';
import twinFryer from '../assets/photos/equipment/twin-tank-fryer.webp';
import dishwasher from '../assets/photos/equipment/dishwasher.webp';
import vegPrep from '../assets/photos/equipment/vegetable-prep-machine.webp';
import mixer from '../assets/photos/equipment/planetary-mixer.webp';
import breadSlicer from '../assets/photos/equipment/bread-slicer.webp';
import prepBench from '../assets/photos/equipment/refrigerated-prep-bench.webp';
import uprightFreezer from '../assets/photos/equipment/upright-freezer.webp';
import chestFreezer from '../assets/photos/equipment/chest-freezer.webp';
import meatSlicer from '../assets/photos/equipment/meat-slicer.webp';
import espresso from '../assets/photos/equipment/espresso-machine.webp';
import foodProcessor from '../assets/photos/equipment/food-processor.webp';
import scales from '../assets/photos/equipment/scales.webp';
import shelving from '../assets/photos/equipment/storage-shelving.webp';
import laundry from '../assets/photos/equipment/laundry.webp';
import cookline from '../assets/photos/cookline-and-benches.webp';
import prep from '../assets/photos/prep-benches.webp';
import wash from '../assets/photos/wash-area.webp';
import floor from '../assets/photos/main-floor.webp';
import freezerShelving from '../assets/photos/freezer-and-shelving.webp';
import type { KitchenConfig } from '../types';
import { hoursLabel } from '../lib/booking';
import { formatPrice } from '../services/api';

export type EquipmentGroup = 'cooking' | 'baking' | 'cold' | 'prep' | 'cleaning';
export const EQUIPMENT_GROUPS: { value: EquipmentGroup | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'cooking', label: 'Cooking' },
  { value: 'baking', label: 'Baking' },
  { value: 'cold', label: 'Fridges and freezers' },
  { value: 'prep', label: 'Food prep' },
  { value: 'cleaning', label: 'Washing and laundry' },
];

export const EQUIPMENT: { name: string; group: EquipmentGroup; text: string; image: string }[] = [
  { name: 'Six-burner gas range with oven', group: 'cooking', text: 'Open burners over a full-size oven, under the main extraction hood.', image: gasRange },
  { name: 'Giorik tilting bratt pan', group: 'cooking', text: '80 L tilting pan with a heavy lid, for sauces, curries and other big batches.', image: brattPan },
  { name: 'Frymax floor fryer', group: 'cooking', text: 'Floor-standing fryer for continuous batches.', image: floorFryer },
  { name: 'Roband contact grill', group: 'cooking', text: 'Ribbed plates for paninis, sandwiches and searing.', image: contactGrill },
  { name: 'Twin-tank benchtop fryers', group: 'cooking', text: 'Two electric tanks with separate temperature controls.', image: twinFryer },
  { name: 'Moffat Turbofan convection oven', group: 'baking', text: 'Digital fan-forced oven on a multi-tray stand.', image: oven },
  { name: 'Planetary mixer, 20 L', group: 'baking', text: 'Three speeds, with dough hook, beater and whisk.', image: mixer },
  { name: 'Silhouette bread slicer', group: 'baking', text: 'Slices whole loaves evenly in one pass.', image: breadSlicer },
  { name: 'Refrigerated prep bench', group: 'cold', text: 'Under-counter fridge with a prep surface on top.', image: prepBench },
  { name: 'Upright freezer', group: 'cold', text: 'Tall stainless steel freezer with shelves.', image: uprightFreezer },
  { name: 'Chest freezer', group: 'cold', text: 'High-capacity freezer for bulk stock.', image: chestFreezer },
  { name: 'Robot Coupe CL50 vegetable machine', group: 'prep', text: 'Slices, grates and shreds large quantities quickly.', image: vegPrep },
  { name: 'Meat and deli slicer', group: 'prep', text: '220 mm blade with adjustable thickness.', image: meatSlicer },
  { name: 'Breville food processor', group: 'prep', text: 'Wide feed chute, with slicing and shredding discs.', image: foodProcessor },
  { name: 'Two-group espresso machine and grinder', group: 'prep', text: 'Two groups, twin steam wands and a hopper grinder.', image: espresso },
  { name: 'Dial scales, 20 kg and 5 kg', group: 'prep', text: 'For batch weighing and portioning.', image: scales },
  { name: 'Storage shelving', group: 'prep', text: 'Wire and steel racks for dry goods and staging.', image: shelving },
  { name: 'Pass-through dishwasher', group: 'cleaning', text: 'Washtech hood dishwasher with racks and a rinse sink.', image: dishwasher },
  { name: 'Washer and dryer', group: 'cleaning', text: 'For aprons, towels and linen.', image: laundry },
];

export const ROOMS = [
  { title: 'Cookline', text: 'Gas range, bratt pan, fryers and convection oven under one large extraction hood.', image: cookline, alt: 'Stainless steel cookline under an extraction hood, with prep benches in front' },
  { title: 'Prep benches', text: 'Long stainless steel benches with room for a team to work side by side.', image: prep, alt: 'Long stainless steel prep benches in a bright white kitchen' },
  { title: 'Wash area', text: 'Pass-through dishwasher, pot sinks and rinse spray.', image: wash, alt: 'Wash area with a hood dishwasher, sinks and cleaning supplies' },
  { title: 'Freezers and shelving', text: 'Chest and upright freezers, with shelves for stock during your shift.', image: freezerShelving, alt: 'Chest freezer beside wire shelving stocked with containers' },
];
export const TOUR_IMAGE = { image: floor, alt: 'The full kitchen floor, looking towards the cookline' };

export const FACTS = [
  ['88 sqm', 'Several work stations in one open room'],
  ['3-phase power', '415 V, plus commercial gas'],
  ['Extraction hood', 'Covers the whole cookline'],
  ['Cool room', 'Walk-in, plus upright and chest freezers'],
];

export const AUDIENCES = [
  { title: 'Delivery and cloud kitchens', text: 'Launch on Uber Eats or DoorDash without a long lease or fit-out. Drivers collect from a separate entrance.', shift: 'Usually 4 to 8 hours, evenings' },
  { title: 'Restaurants and cafes', text: 'Extra capacity for catering orders, busy weekends or batch prep, away from your own service.', shift: 'Usually 6 hours, early mornings' },
  { title: 'Caterers and events', text: 'Cook for weddings, corporate events and private functions at full scale.', shift: 'Usually 6 to 8 hours' },
  { title: 'Bakers and independent chefs', text: 'Bread, cakes and pastry with a convection oven, 20 L mixer and bread slicer.', shift: 'Usually 4 to 8 hours' },
  { title: 'New products and menus', text: 'Test recipes, bottle small batches of sauce, or trial a menu before you invest in your own kitchen.', shift: 'From a short test shift upwards' },
  { title: 'Filming, classes and teams', text: 'Recipe videos, food photography, cooking demonstrations and team events.', shift: 'Whatever the day needs' },
];

export const STEPS = [
  { title: 'Pick a time', text: 'Choose a date, start time and length. You see straight away whether the kitchen is free, and the full price.' },
  { title: 'Send your request', text: 'Tell us what you are making. We hold the time for you while we check it.' },
  { title: 'Pay the invoice', text: 'Once approved, you get a tax invoice with bank transfer or PayID details.' },
  { title: 'Come and cook', text: 'When your payment is recorded, your door code appears in your account.' },
];

export const BENEFITS = [
  ['No fit-out cost', 'Skip the grease trap, extraction canopy and council works of building your own kitchen.'],
  ['Pay for the hours you use', 'No lease. If you cook 12 hours a week, you pay for 12 hours.'],
  ['We look after the equipment', 'Repairs and maintenance are ours, so your shift goes on production.'],
];

export const NEEDS = ['Food Safety Supervisor certificate', 'Public liability insurance', 'Food business registration with your council'];

/** Answers use the live settings, so they can't disagree with what the booking form charges. */
export const faqs = (c: KitchenConfig | null): { q: string; a: string }[] => {
  const min = c ? hoursLabel(c.min_rental_hours) : 'shown in the booking form';
  const packages = (c?.packages || []).map((p) => `${hoursLabel(p.hours)} for ${formatPrice(p.price)}`).join(', ');
  return [
    { q: 'How does hourly hire work?', a: 'Choose a date, start time and length, and send a request. We check it, then issue an invoice with payment details. Once your payment is recorded, your door code appears in your account. Bring your ingredients and your team, cook, clean down and check out.' },
    { q: 'What is the shortest booking?', a: c ? `The shortest booking is ${min}. Allow time to set up and clean down.` : 'The booking form shows the shortest booking.' },
    { q: 'What does it cost?', a: c ? `The hourly rate is ${formatPrice(c.hourly_rental_rate)} plus GST.${packages ? ` Packages, plus GST: ${packages}.` : ''} The booking form shows the full price including GST before you send a request.` : 'The booking form shows the full price including GST before you send a request.' },
    { q: 'Can I book a full day or a regular slot?', a: 'Yes. You can book up to 24 hours at once. From your account you can also repeat the same shift every week or fortnight, up to 12 times. For longer arrangements, send us an enquiry.' },
    { q: 'Will other people be in the kitchen at the same time?', a: 'The kitchen is a shared commercial space, so other cooks may be working at the same time. Your booking includes one dedicated bench. Burners, ovens and dishwashers are shared, so please list what you need when you book and we will coordinate it.' },
    { q: 'What equipment is included?', a: 'Everything in the equipment list above is included, along with staging space in the cool room during your shift.' },
    { q: 'Can I bring my own ingredients and tools?', a: 'Yes. Bring your ingredients, knives, bakeware and packaging. Food must be kept in food-grade containers. Longer-term cool room, freezer and dry storage is available separately.' },
    { q: 'Do I have to clean up?', a: 'Yes. Sweep your area, wipe down the benches and wash what you used. Extra fees may apply if the kitchen is not left clean.' },
    { q: 'Is there a bond?', a: c ? `Yes, ${formatPrice(c.security_deposit)}, refundable. It is on your invoice and is returned after we inspect the kitchen at the end of your shift.` : 'Yes, a refundable bond is on your invoice. It is returned after we inspect the kitchen at the end of your shift.' },
    { q: 'How do I cancel or change a booking?', a: 'You can cancel a booking you have not paid for from your account. For a paid booking, contact us. You can cancel or reschedule with a full refund up to 48 hours before your start time. Inside 48 hours, rescheduling depends on availability and has a 20% fee.' },
    { q: 'When do I pay?', a: 'After we approve your request you receive an invoice. It must be paid before your shift, because the door code is issued once the payment is recorded.' },
    { q: 'Can I use the kitchen for delivery orders?', a: 'Yes. There is a courier pick-up point with its own entrance, so Uber Eats, DoorDash and Menulog drivers can collect without walking through the kitchen.' },
    { q: 'What food safety rules apply?', a: 'At least one person on shift must hold a recognised Food Safety Supervisor certificate, and every business needs public liability insurance. You can upload both to your account. The Terms and Conditions have the details.' },
  ];
};

export const ENQUIRY_TYPES = ['Kitchen hire', 'Storage space', 'Regular weekly or monthly hire', 'Special equipment or production', 'Book a tour', 'Something else'];

export const GUIDELINES = [
  { title: 'When you arrive', items: ['Let yourself in with your door code.', 'Wear clean clothing, enclosed non-slip shoes and a hair covering.', 'Sign in at the entrance.'] },
  { title: 'Using the equipment', items: ['Turn the extraction hood on before using burners, ovens or fryers.', 'Never pour oil or grease down a sink. Use the oil recycling drum.', 'Tell us straight away if something is broken.'] },
  { title: 'Food safety', items: ['Seal, date and allergen-label everything in the cool room.', 'Cool cooked food from 60°C to 21°C within 2 hours, then from 21°C to 5°C within 4 more hours.', 'Keep raw and cooked food apart.'] },
  { title: 'Before you leave', items: ['Wipe and sanitise every stainless steel surface.', 'Wash and dry the utensils and small equipment you used.', 'Mop the floor with hot water and detergent.', 'Take bagged rubbish to the bins outside.'] },
];
