import {
  LayoutDashboard, CalendarDays, Megaphone, Ticket, Images, Settings, Users,
  ScrollText, ArrowRightLeft, UserRound, ExternalLink, CalendarClock, type LucideIcon,
} from "lucide-react";

export type Destination = { label: string; icon: LucideIcon; href?: string };
type Group = { title: string; ownerOnly?: boolean; items: Destination[] };

export const overview = "/manage/dashboard";
export const profile = overview + "/profile";
export const team = overview + "/team";
export const events = overview + "/events";
export const registrations = overview + "/registrations";
export const updates = overview + '/updates';
export const schedule = overview + "/schedule";
export const navigation: Group[] = [
  { title: "Main", items: [{ label: "Overview", icon: LayoutDashboard, href: overview }] },
  { title: "Content", items: [
    { label: "Events", icon: CalendarDays, href: events }, { label: "Schedule", icon: CalendarClock, href: schedule },
    { label: "Updates", icon: Megaphone, href: updates }, { label: "Registrations", icon: Ticket, href: registrations },
    { label: "Media Library", icon: Images },
  ] },
  { title: "Administration", ownerOnly: true, items: [
    { label: "Website Settings", icon: Settings }, { label: "Team Management", icon: Users, href: team },
    { label: "Audit Logs", icon: ScrollText }, { label: "Ownership Transfer", icon: ArrowRightLeft },
  ] },
  { title: "Account", items: [
    { label: "My Profile", icon: UserRound, href: profile },
    { label: "View Website", icon: ExternalLink, href: "/" },
  ] },
];
