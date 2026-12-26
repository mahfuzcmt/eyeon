-- EyeOn V41: the monthly subscription charge is set per user (owner, 2026-12-26). A Super Admin
-- gives it when creating the user; 500 BDT unless another amount (400, 450, 300 ...) is entered.
-- It is the amount per tracker per month that the user's Subscription screen asks them to send
-- to the bKash / Nagad number before the expiry date. Existing users get 500.
--
-- Rollback: ALTER TABLE users DROP COLUMN subscription_charge_bdt;

ALTER TABLE users ADD COLUMN subscription_charge_bdt INTEGER NOT NULL DEFAULT 500
    CHECK (subscription_charge_bdt BETWEEN 0 AND 100000);
