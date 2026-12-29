# IAM account password policy (TC-1625).
#
# This is an account-wide setting (one per AWS account, not per Terraform root), so it is defined
# here rather than in the shared module - a shared-module copy would create a second, conflicting
# policy when grn-staging applies. grn-staging runs in this same account (164804461258) and must
# NOT define an aws_iam_account_password_policy resource.
#
# Minimum length, character class, and reuse requirements are enforced. max_password_age and
# hard_expiry are deliberately left unset: current NIST guidance (SP 800-63B) discourages forced
# periodic password expiry, as it tends to push users toward weaker, more predictable passwords.
resource "aws_iam_account_password_policy" "this" {
  minimum_password_length        = 14
  require_lowercase_characters   = true
  require_uppercase_characters   = true
  require_numbers                = true
  require_symbols                = true
  allow_users_to_change_password = true
  password_reuse_prevention      = 5
}
