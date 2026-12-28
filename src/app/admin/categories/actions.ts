"use server";

import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  imageUrl: string | null;
  sortOrder: number;
};

type SaveResult =
  | { category: CategoryRow; error?: undefined }
  | { error: string; category?: undefined };

const rowSelect = { id: true, name: true, slug: true, imageUrl: true, sortOrder: true } as const;

async function checkAdmin() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") throw new Error("Unauthorized");
}

const catSchema = z.object({
  name: z.string().trim().min(1, "Category name is required.").max(100, "Category name is too long."),
  slug: z
    .string()
    .trim()
    .min(1, "Slug is required.")
    .max(100, "Slug is too long.")
    .regex(/^[a-z0-9-]+$/, "Slug can only use small letters, numbers and hyphens."),
  imageUrl: z.literal("").or(z.url("Image URL is not valid. It should start with https://")),
});

function parseCategory(formData: FormData) {
  return catSchema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug"),
    imageUrl: String(formData.get("imageUrl") ?? "").trim(),
  });
}

function saveError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  if (code === "P2002") return "Another category already uses this name or slug.";
  if (code === "P2025") return "This category no longer exists. Please reload the page.";
  console.error("category save error:", err);
  return "Could not save the category. Please try again.";
}

function refreshCategories() {
  // Expire immediately (not stale-while-revalidate) so the next page load
  // already shows the change. Cached product data embeds category names too.
  updateTag("categories");
  updateTag("products");
  revalidatePath("/admin/categories");
}

export async function createCategory(formData: FormData): Promise<SaveResult> {
  await checkAdmin();
  const parsed = parseCategory(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let category: CategoryRow;
  try {
    const last = await prisma.category.aggregate({ _max: { sortOrder: true } });
    category = await prisma.category.create({
      data: {
        ...parsed.data,
        imageUrl: parsed.data.imageUrl || null,
        sortOrder: (last._max.sortOrder ?? 0) + 1,
      },
      select: rowSelect,
    });
  } catch (err) {
    return { error: saveError(err) };
  }
  refreshCategories();
  return { category };
}

export async function updateCategory(id: string, formData: FormData): Promise<SaveResult> {
  await checkAdmin();
  const parsed = parseCategory(formData);
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  let category: CategoryRow;
  try {
    category = await prisma.category.update({
      where: { id },
      data: { ...parsed.data, imageUrl: parsed.data.imageUrl || null },
      select: rowSelect,
    });
  } catch (err) {
    return { error: saveError(err) };
  }
  refreshCategories();
  return { category };
}

const orderSchema = z.array(z.string().min(1)).min(1).max(1000);

/** Saves the full category order: position in `ids` becomes sortOrder 1..n. */
export async function reorderCategories(ids: string[]): Promise<{ error?: string }> {
  await checkAdmin();
  const parsed = orderSchema.safeParse(ids);
  if (!parsed.success || new Set(parsed.data).size !== parsed.data.length) {
    return { error: "Invalid order. Please reload the page and try again." };
  }

  try {
    const existing = await prisma.category.findMany({ select: { id: true } });
    const known = new Set(existing.map((c) => c.id));
    if (known.size !== parsed.data.length || !parsed.data.every((id) => known.has(id))) {
      return { error: "Categories were changed elsewhere. Please reload the page and try again." };
    }
    await prisma.$executeRaw`
      UPDATE "Category" AS c
      SET "sortOrder" = o.pos::int
      FROM unnest(${parsed.data}::text[]) WITH ORDINALITY AS o(id, pos)
      WHERE c."id" = o.id
    `;
  } catch (err) {
    console.error("reorderCategories error:", err);
    return { error: "Could not save the new order. Please try again." };
  }
  refreshCategories();
  return {};
}

export async function deleteCategory(id: string): Promise<{ error?: string }> {
  await checkAdmin();
  try {
    await prisma.category.delete({ where: { id } });
  } catch (err) {
    // P2025: already deleted elsewhere — the outcome the admin wanted.
    if ((err as { code?: string } | null)?.code !== "P2025") {
      console.error("deleteCategory error:", err);
      return { error: "Could not delete the category. Please try again." };
    }
  }
  refreshCategories();
  return {};
}
