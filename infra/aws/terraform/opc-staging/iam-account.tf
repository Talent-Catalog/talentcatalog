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

# MFA enforcement for human console users (TC-1625).
#
# Like the password policy above, this lives in the opc-staging root rather than the shared
# module: grn-staging runs in this same account (164804461258), and a shared-module copy would
# try to create a second group and policy with the same names.
#
# Members of the group can always manage their own password and MFA device. From
# mfa_enforcement_start onwards, every other action is denied unless the request was made with MFA.
# Before that date the deny statement never matches, so the policy has no effect, and enforcement
# begins on its own without another apply.
locals {
  # Remove this date (and the DateGreaterThan condition below) once the MFA rollout is complete,
  # so that the deny applies unconditionally.
  mfa_enforcement_start = "2027-01-11T00:00:00Z"
}

data "aws_caller_identity" "current" {}

# HUMAN CONSOLE USERS ONLY. Users are added to this group by hand, not through Terraform.
#
# Never add service users with access keys (e.g. cicd-ecr-push, tc-dev-s3-access, the Terraform
# runner). Calls made with long-term access keys can't carry MFA, so after mfa_enforcement_start
# every one of their API calls would be denied.
resource "aws_iam_group" "HumansRequireMFA" {
  name = "HumansRequireMFA"
}

data "aws_iam_policy_document" "HumansRequireMFA" {
  statement {
    sid    = "AllowViewAccountInfo"
    effect = "Allow"
    actions = [
      "iam:GetAccountPasswordPolicy",
      "iam:ListVirtualMFADevices",
    ]
    resources = ["*"]
  }

  statement {
    sid    = "AllowManageOwnPassword"
    effect = "Allow"
    actions = [
      "iam:ChangePassword",
      "iam:GetUser",
    ]
    resources = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:user/$${aws:username}"]
  }

  # Users name their virtual MFA device themselves (free text), so this can't be scoped to their
  # username.
  statement {
    sid       = "AllowCreateVirtualMFADevice"
    effect    = "Allow"
    actions   = ["iam:CreateVirtualMFADevice"]
    resources = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:mfa/*"]
  }

  statement {
    sid    = "AllowManageOwnMFADevice"
    effect = "Allow"
    actions = [
      "iam:EnableMFADevice",
      "iam:GetMFADevice",
      "iam:ListMFADevices",
      "iam:ResyncMFADevice",
    ]
    resources = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:user/$${aws:username}"]
  }

  # Both conditions must hold for the deny to apply: the request has no MFA, AND the enforcement
  # date has passed. BoolIfExists also matches requests where the key is absent (long-term access
  # keys).
  statement {
    sid    = "DenyAllExceptListedIfNoMFA"
    effect = "Deny"
    not_actions = [
      "iam:ChangePassword",
      "iam:CreateVirtualMFADevice",
      "iam:EnableMFADevice",
      "iam:GetAccountPasswordPolicy",
      "iam:GetMFADevice",
      "iam:GetUser",
      "iam:ListMFADevices",
      "iam:ListVirtualMFADevices",
      "iam:ResyncMFADevice",
      "sts:GetSessionToken",
    ]
    resources = ["*"]

    condition {
      test     = "BoolIfExists"
      variable = "aws:MultiFactorAuthPresent"
      values   = ["false"]
    }

    condition {
      test     = "DateGreaterThan"
      variable = "aws:CurrentTime"
      values   = [local.mfa_enforcement_start]
    }
  }
}

# The description deliberately omits the enforcement date: a description change forces the policy
# to be replaced, while a policy document change is an in-place update.
resource "aws_iam_policy" "HumansRequireMFA" {
  name        = "HumansRequireMFA"
  description = "Allows self-service password and MFA management; denies all other actions unless signed in with MFA (TC-1625)"
  policy      = data.aws_iam_policy_document.HumansRequireMFA.json
}

resource "aws_iam_group_policy_attachment" "HumansRequireMFA" {
  group      = aws_iam_group.HumansRequireMFA.name
  policy_arn = aws_iam_policy.HumansRequireMFA.arn
}
