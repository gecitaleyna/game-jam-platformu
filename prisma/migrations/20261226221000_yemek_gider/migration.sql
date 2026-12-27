-- AlterTable
ALTER TABLE "Meal" ADD COLUMN     "paidKurus" INTEGER;

ALTER TABLE "Meal" ADD CONSTRAINT "meal_paid_check" CHECK ("paidKurus" >= 0);
