import {
  Briefcase,
  Gamepad2,
  GraduationCap,
  HandHeart,
  HeartHandshake,
  HeartPulse,
  Laptop,
  ShoppingBag,
  Sprout,
  Stethoscope,
  Store,
  Users,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  consumer: ShoppingBag,
  business_professional: Briefcase,
  healthcare_professional: Stethoscope,
  patient: HeartPulse,
  caregiver: HandHeart,
  teen: Sprout,
  parents: HeartHandshake,
  student: GraduationCap,
  students: GraduationCap,
  gamer: Gamepad2,
  gamers: Gamepad2,
  it_decision_maker: Laptop,
  small_business: Store,
};
/** The icon of an audience segment, the same on every screen. */
export const segmentIcon = (key: string): LucideIcon => ICONS[key] ?? Users;
