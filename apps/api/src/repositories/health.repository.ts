export interface HealthDatabase {
  $queryRaw(
    strings: TemplateStringsArray,
    ...values: unknown[]
  ): PromiseLike<unknown>;
}

export async function pingDatabase(db: HealthDatabase): Promise<void> {
  await db.$queryRaw`SELECT 1`;
}
