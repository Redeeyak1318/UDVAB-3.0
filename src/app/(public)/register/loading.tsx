import { LoadingIndicator } from "@/components/ui";
import { Navigation } from "@/components/layout/Navigation";
import { Container } from "@/components/layout/Container";
import "../home.css";
import "./register.css";

export default function Loading() {
  return <div className="festival"><Navigation page="register" /><main>
    <Container className="directory"><h1>Registration</h1><LoadingIndicator label="Loading registration details" /></Container>
  </main></div>;
}
