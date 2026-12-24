using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <summary>
    /// Widens three check constraints and changes nothing else: PAYPAL becomes an allowed provider of a checkout session and of a webhook event, and ONLINE_PAYPAL an allowed payment method.
    /// Existing rows are untouched and Stripe keeps working. Needed only while <c>Payments:PayPal:Enabled</c> is on; see <see cref="FeatureMigrations"/>. Never applied automatically.
    /// </summary>
    public partial class AddPayPalPayments : Migration
    {
        public const string Id = "20261221231740_AddPayPalPayments";
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_payments_method",
                table: "payments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_payment_webhook_events_provider",
                table: "payment_webhook_events");

            migrationBuilder.DropCheckConstraint(
                name: "CK_payment_checkout_sessions_provider",
                table: "payment_checkout_sessions");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payments_method",
                table: "payments",
                sql: "[method] IN (N'BANK_TRANSFER', N'ONLINE_CARD', N'ONLINE_PAYPAL')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payment_webhook_events_provider",
                table: "payment_webhook_events",
                sql: "[provider] IN (N'STRIPE', N'PAYPAL')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payment_checkout_sessions_provider",
                table: "payment_checkout_sessions",
                sql: "[provider] IN (N'STRIPE', N'PAYPAL')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_payments_method",
                table: "payments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_payment_webhook_events_provider",
                table: "payment_webhook_events");

            migrationBuilder.DropCheckConstraint(
                name: "CK_payment_checkout_sessions_provider",
                table: "payment_checkout_sessions");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payments_method",
                table: "payments",
                sql: "[method] IN (N'BANK_TRANSFER', N'ONLINE_CARD')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payment_webhook_events_provider",
                table: "payment_webhook_events",
                sql: "[provider] IN (N'STRIPE')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payment_checkout_sessions_provider",
                table: "payment_checkout_sessions",
                sql: "[provider] IN (N'STRIPE')");
        }
    }
}
