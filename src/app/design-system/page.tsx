import { notFound } from "next/navigation";
import { RotateCcw } from "lucide-react";
import { Container } from "@/components/layout/Container";
import {
  Badge, Button, Divider, LoadingIndicator, SectionHeading, Select, TextArea, TextInput,
} from "@/components/ui";

export const metadata = { title: "Design system | UDVAB 3.0", robots: { index: false } };

const colors = [
  ["Canvas", "bg-canvas"], ["Paper", "bg-paper"], ["Ink", "bg-ink"],
  ["Secondary", "bg-secondary"], ["Accent", "bg-accent"], ["Dark", "bg-dark"], ["Line", "bg-line"],
];

export default function DesignSystem() {
  if (process.env.NODE_ENV !== "development") notFound();

  return (
    <main>
      <Container className="grid gap-8 py-12">
        <header className="grid gap-5">
          <span className="technical">UDVAB 3.0 / Development preview</span>
          <h1>Design system</h1>
          <p className="text-lg text-secondary">Anton headings, Space Grotesk body text and IBM Plex Mono labels.</p>
        </header>
        <Divider />
        <SectionHeading>Palette</SectionHeading>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
          {colors.map(([name, color]) => (
            <li key={name} className="technical">
              <div className={`mb-2 h-20 border border-line ${color}`} />{name}
            </li>
          ))}
        </ul>
        <Divider />
        <SectionHeading>Controls</SectionHeading>
        <form className="grid gap-6 sm:grid-cols-2">
          <TextInput label="Title" placeholder="Enter a title" />
          <Select label="Format"><option>Short text</option><option>Long text</option></Select>
          <TextArea label="Description" placeholder="Try entering some text" />
          <TextInput label="Edition" defaultValue="3.0" disabled />
          <div className="flex flex-wrap gap-4 sm:col-span-2">
            <Button type="reset">Reset fields <RotateCcw size={18} aria-hidden="true" /></Button>
            <Button disabled>Disabled</Button>
          </div>
        </form>
        <Divider />
        <div className="flex flex-wrap items-center gap-6"><Badge>Draft</Badge><LoadingIndicator /></div>
      </Container>
    </main>
  );
}
