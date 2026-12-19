import { z } from "zod";

export const UuidSchema = z.uuid();
export const DateOnlySchema = z.iso.date();
export const IsoDateTimeSchema = z.iso.datetime();
