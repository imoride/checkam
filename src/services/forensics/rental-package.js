'use strict'

// Nigerian rental "total package" calculator.
//
// A listing almost always advertises ONLY the headline rent (e.g. ₦3.5M/yr).
// But what a tenant actually pays up front is the rent PLUS the standard fees:
//   • Agency / agent fee    — conventionally 10% of the annual rent
//   • Legal / agreement fee — conventionally 10% of the annual rent
//   • Caution / security deposit — varies; only counted when explicitly stated
//
// So when only the rent is known we ESTIMATE the package using the 10%+10%
// convention and clearly flag it as estimated. When the caption itemises the
// real fees we use those exact figures and drop the "estimated" flag.

const AGENCY_RATE = 0.10
const AGREEMENT_RATE = 0.10

function computePackage({ rent_naira, period, agentFee, agreementFee, cautionFee } = {}) {
  const rent = Number(rent_naira)
  if (!Number.isFinite(rent) || rent <= 0) return null

  // Estimated only when BOTH primary fees had to be derived from the convention.
  const estimated = agentFee == null && agreementFee == null

  // NB: Number(null) === 0 (a finite number), so guard for null/undefined
  // FIRST — otherwise an unstated fee would silently become ₦0 instead of the
  // estimated 10%.
  const given = (v) => v != null && Number.isFinite(Number(v))
  const agency = given(agentFee) ? Math.round(Number(agentFee)) : Math.round(rent * AGENCY_RATE)
  const agreement = given(agreementFee) ? Math.round(Number(agreementFee)) : Math.round(rent * AGREEMENT_RATE)
  const caution = given(cautionFee) ? Math.round(Number(cautionFee)) : 0

  const total = rent + agency + agreement + caution

  return {
    rent_naira: rent,
    period: period || 'yearly',
    agent_fee_naira: agency,
    agreement_fee_naira: agreement,
    caution_fee_naira: caution || null,
    total_package_naira: total,
    estimated
  }
}

module.exports = { computePackage, AGENCY_RATE, AGREEMENT_RATE }
