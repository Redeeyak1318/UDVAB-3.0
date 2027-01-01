"use server";

import { formsConnection } from "@/services/google-forms";

export async function testConnection() {
  return formsConnection(true);
}
