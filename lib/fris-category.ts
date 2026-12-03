import prisma from "@/db"

/**
 * The key of the category FRIS claims sit in: `fris_claim` where it exists,
 * otherwise `fris_application` (production has only that one).
 */
export async function frisClaimKey(): Promise<string> {
  const claim = await prisma.formCategory.findUnique({ where: { key: "fris_claim" }, select: { id: true } })
  return claim ? "fris_claim" : "fris_application"
}
