"use client";

import React, { useEffect, useState } from "react";
import { Plus, Users, Trash2, Tag, Copy, Check } from "lucide-react";
import { ref, onValue, set, remove, update, database } from "@/lib/firebase";
import { formatRupees, Offer, ReferralCode } from "@printmart/shared";
import {
  AdminDataTable,
  AdminEmptyState,
  AdminModal,
  AdminPageHeader,
  AdminRadioOption,
  AdminTextField,
  Button,
  Card,
  Chip,
  RadioGroup,
  Surface,
  Table,
  Tabs,
} from "@/components/admin/AdminUI";

export default function AdminOffersPage() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [referrals, setReferrals] = useState<ReferralCode[]>([]);
  const [activeTab, setActiveTab] = useState<string>("coupons");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const [isOfferModalOpen, setIsOfferModalOpen] = useState<boolean>(false);
  const [isRefModalOpen, setIsRefModalOpen] = useState<boolean>(false);

  const [code, setCode] = useState<string>("");
  const [title, setTitle] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [discountType, setDiscountType] = useState<"PERCENTAGE" | "FLAT">("PERCENTAGE");
  const [discountValue, setDiscountValue] = useState<string>("20");
  const [minOrderRupees, setMinOrderRupees] = useState<string>("5.00");
  const [maxDiscountRupees, setMaxDiscountRupees] = useState<string>("50.00");
  const [usageLimit, setUsageLimit] = useState<string>("1000");

  const [refCode, setRefCode] = useState<string>("");
  const [refDiscount, setRefDiscount] = useState<string>("15");

  useEffect(() => {
    const unsubOffers = onValue(ref(database, "offers"), (snap) => {
      if (snap.exists()) {
        setOffers(Object.values(snap.val()));
      } else {
        const defaultOffer: Offer = {
          offerId: "OFFER_WELCOME",
          code: "WELCOME50",
          title: "Flat 50% Off First Print",
          description: "New user welcome coupon",
          discountType: "PERCENTAGE",
          discountValue: 50,
          minOrderPaise: 200,
          maxDiscountPaise: 2000,
          minPages: 1,
          validFrom: Date.now() - 10000,
          validUntil: Date.now() + 365 * 24 * 60 * 60 * 1000,
          globalUsageLimit: 1000,
          perUserUsageLimit: 1,
          currentUsage: 0,
          applicableMachines: ["ALL"],
          active: true,
        };
        set(ref(database, "offers/OFFER_WELCOME"), defaultOffer);
      }
    });

    const unsubRef = onValue(ref(database, "referrals"), (snap) => {
      if (snap.exists()) setReferrals(Object.values(snap.val()));
      else setReferrals([]);
    });

    return () => {
      unsubOffers();
      unsubRef();
    };
  }, []);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(text);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleToggleOfferActive = async (offerId: string, currentStatus: boolean) => {
    await update(ref(database, `offers/${offerId}`), { active: !currentStatus });
  };

  const handleCreateOffer = async () => {
    if (!code.trim() || !title.trim()) return;
    const offerId = `OFFER_${code.trim().toUpperCase()}`;
    const minOrderPaise = Math.round(parseFloat(minOrderRupees || "0") * 100);
    const maxDiscountPaise = Math.round(parseFloat(maxDiscountRupees || "0") * 100);

    const newOffer: Offer = {
      offerId,
      code: code.trim().toUpperCase(),
      title: title.trim(),
      description: description.trim() || title.trim(),
      discountType,
      discountValue: Number(discountValue) || 10,
      minOrderPaise,
      maxDiscountPaise: discountType === "PERCENTAGE" ? maxDiscountPaise : minOrderPaise,
      minPages: 1,
      validFrom: Date.now(),
      validUntil: Date.now() + 365 * 24 * 60 * 60 * 1000,
      globalUsageLimit: Number(usageLimit) || 1000,
      perUserUsageLimit: 1,
      currentUsage: 0,
      applicableMachines: ["ALL"],
      active: true,
    };

    await set(ref(database, `offers/${offerId}`), newOffer);
    setCode("");
    setTitle("");
    setDescription("");
    setIsOfferModalOpen(false);
  };

  const handleCreateReferral = async () => {
    if (!refCode.trim()) return;
    const cleanCode = refCode.trim().toUpperCase();
    const newRef: ReferralCode = {
      code: cleanCode,
      ownerUid: "ADMIN_PROGRAM",
      refereeDiscountPercent: Number(refDiscount) || 15,
      rewardPaise: 500,
      totalConversions: 0,
      active: true,
      createdAt: Date.now(),
    };
    await set(ref(database, `referrals/${cleanCode}`), newRef);
    setRefCode("");
    setIsRefModalOpen(false);
  };

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <AdminPageHeader
        title="Offers, Coupons & Referrals"
        description="Manage student promo codes, flat vouchers, and campus referral incentives."
        actions={
          activeTab === "coupons" ? (
            <Button variant="primary" size="sm" onPress={() => setIsOfferModalOpen(true)} className="gap-1.5">
              <Plus className="w-4 h-4" />
              <span>Create Coupon</span>
            </Button>
          ) : (
            <Button variant="primary" size="sm" onPress={() => setIsRefModalOpen(true)} className="gap-1.5">
              <Plus className="w-4 h-4" />
              <span>Generate Referral</span>
            </Button>
          )
        }
      />

      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(k: any) => setActiveTab(String(k))}
      >
        <Tabs.ListContainer>
          <Tabs.List aria-label="Offers sections">
            <Tabs.Tab id="coupons" className="gap-1.5">
              <Tag className="w-3.5 h-3.5" />
              <span>Coupons ({offers.length})</span>
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="referrals" className="gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>Referrals ({referrals.length})</span>
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>

        <Tabs.Panel id="coupons" className="pt-4">
          <Card variant="default" className="shadow-xs">
            <Card.Content className="p-0">
              {offers.length === 0 ? (
                <AdminEmptyState
                  icon={<Tag className="w-6 h-6" />}
                  title="No promo coupons active"
                  description="Click Create Coupon to launch a discount campaign."
                />
              ) : (
                <>
                  <div className="hidden md:block">
                    <AdminDataTable
                      ariaLabel="Promotional coupons"
                      columns={[
                        { key: "code", label: "Code" },
                        { key: "title", label: "Offer" },
                        { key: "discount", label: "Discount" },
                        { key: "min", label: "Min Order" },
                        { key: "usage", label: "Redemptions" },
                        { key: "status", label: "Status" },
                        { key: "actions", label: "Actions", className: "text-right" },
                      ]}
                    >
                      {offers.map((offer) => (
                        <Table.Row key={offer.offerId} id={offer.offerId}>
                          <Table.Cell>
                            <div className="flex items-center gap-1.5">
                              <Chip size="sm" variant="soft" color="accent">
                                <Chip.Label className="font-mono font-bold">{offer.code}</Chip.Label>
                              </Chip>
                              <Button isIconOnly size="sm" variant="ghost" aria-label="Copy" onPress={() => handleCopy(offer.code)}>
                                {copiedCode === offer.code ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
                              </Button>
                            </div>
                          </Table.Cell>
                          <Table.Cell>
                            <div className="flex flex-col">
                              <span className="font-semibold text-xs text-foreground">{offer.title}</span>
                              <span className="text-[11px] text-muted">{offer.description}</span>
                            </div>
                          </Table.Cell>
                          <Table.Cell className="text-xs font-bold">
                            {offer.discountType === "PERCENTAGE"
                              ? `${offer.discountValue}% OFF`
                              : `₹${offer.discountValue} FLAT`}
                            {offer.maxDiscountPaise && offer.discountType === "PERCENTAGE" && (
                              <span className="text-[10px] text-muted block font-normal">
                                up to {formatRupees(offer.maxDiscountPaise)}
                              </span>
                            )}
                          </Table.Cell>
                          <Table.Cell className="text-xs tabular-nums">{formatRupees(offer.minOrderPaise)}</Table.Cell>
                          <Table.Cell className="text-xs tabular-nums">
                            <strong>{offer.currentUsage || 0}</strong> / {offer.globalUsageLimit}
                          </Table.Cell>
                          <Table.Cell>
                            <Button
                              size="sm"
                              variant={offer.active ? "secondary" : "tertiary"}
                              onPress={() => handleToggleOfferActive(offer.offerId, Boolean(offer.active))}
                              className="h-7 text-[11px] font-bold"
                            >
                              {offer.active ? "Active" : "Disabled"}
                            </Button>
                          </Table.Cell>
                          <Table.Cell className="text-right">
                            <Button
                              isIconOnly
                              size="sm"
                              variant="danger-soft"
                              aria-label="Delete coupon"
                              onPress={() => remove(ref(database, `offers/${offer.offerId}`))}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </AdminDataTable>
                  </div>

                  <div className="md:hidden flex flex-col gap-2.5 p-3">
                    {offers.map((offer) => (
                      <Surface key={offer.offerId} variant="secondary" className="rounded-xl p-3.5 flex flex-col gap-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Chip size="sm" variant="soft" color="accent">
                              <Chip.Label className="font-mono font-bold">{offer.code}</Chip.Label>
                            </Chip>
                            <Button isIconOnly size="sm" variant="ghost" aria-label="Copy" onPress={() => handleCopy(offer.code)}>
                              {copiedCode === offer.code ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
                            </Button>
                          </div>
                          <span className="text-xs font-extrabold text-foreground">
                            {offer.discountType === "PERCENTAGE"
                              ? `${offer.discountValue}% OFF`
                              : `₹${offer.discountValue} FLAT`}
                          </span>
                        </div>
                        <div>
                          <p className="text-xs font-bold text-foreground">{offer.title}</p>
                          <p className="text-[11px] text-muted">
                            Min {formatRupees(offer.minOrderPaise)} • Used {offer.currentUsage || 0}/{offer.globalUsageLimit}
                          </p>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <Button
                            size="sm"
                            variant={offer.active ? "primary" : "tertiary"}
                            onPress={() => handleToggleOfferActive(offer.offerId, Boolean(offer.active))}
                          >
                            {offer.active ? "Active" : "Disabled"}
                          </Button>
                          <Button
                            isIconOnly
                            size="sm"
                            variant="danger-soft"
                            aria-label="Delete coupon"
                            onPress={() => remove(ref(database, `offers/${offer.offerId}`))}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </Surface>
                    ))}
                  </div>
                </>
              )}
            </Card.Content>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel id="referrals" className="pt-4">
          <Card variant="default" className="shadow-xs">
            <Card.Content className="p-0">
              {referrals.length === 0 ? (
                <AdminEmptyState
                  icon={<Users className="w-6 h-6" />}
                  title="No referral codes yet"
                  description="Click Generate Referral to create your first ambassador code."
                />
              ) : (
                <>
                  <div className="hidden md:block">
                    <AdminDataTable
                      ariaLabel="Referral codes"
                      columns={[
                        { key: "code", label: "Referral Code" },
                        { key: "discount", label: "Referee Discount" },
                        { key: "reward", label: "Referrer Reward" },
                        { key: "conv", label: "Conversions" },
                        { key: "status", label: "Status" },
                        { key: "actions", label: "Actions", className: "text-right" },
                      ]}
                    >
                      {referrals.map((r) => (
                        <Table.Row key={r.code} id={r.code}>
                          <Table.Cell>
                            <div className="flex items-center gap-1.5">
                              <Chip size="sm" variant="soft" color="accent">
                                <Chip.Label className="font-mono font-bold">{r.code}</Chip.Label>
                              </Chip>
                              <Button isIconOnly size="sm" variant="ghost" aria-label="Copy" onPress={() => handleCopy(r.code)}>
                                {copiedCode === r.code ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-muted" />}
                              </Button>
                            </div>
                          </Table.Cell>
                          <Table.Cell className="text-xs font-bold">{r.refereeDiscountPercent}% OFF first order</Table.Cell>
                          <Table.Cell className="text-xs font-semibold text-accent">{formatRupees(r.rewardPaise || 500)}</Table.Cell>
                          <Table.Cell className="text-xs tabular-nums"><strong>{r.totalConversions || 0}</strong> prints</Table.Cell>
                          <Table.Cell>
                            <Chip size="sm" variant="soft" color="success">
                              <Chip.Label className="text-[10px] font-bold">Active</Chip.Label>
                            </Chip>
                          </Table.Cell>
                          <Table.Cell className="text-right">
                            <Button
                              isIconOnly
                              size="sm"
                              variant="danger-soft"
                              aria-label="Delete referral"
                              onPress={() => remove(ref(database, `referrals/${r.code}`))}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </Table.Cell>
                        </Table.Row>
                      ))}
                    </AdminDataTable>
                  </div>

                  <div className="md:hidden flex flex-col gap-2.5 p-3">
                    {referrals.map((r) => (
                      <Surface key={r.code} variant="secondary" className="rounded-xl p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <Chip size="sm" variant="soft" color="accent">
                            <Chip.Label className="font-mono font-bold">{r.code}</Chip.Label>
                          </Chip>
                          <p className="text-xs font-semibold text-foreground">{r.refereeDiscountPercent}% OFF • Reward {formatRupees(r.rewardPaise || 500)}</p>
                          <p className="text-[11px] text-muted">{r.totalConversions || 0} conversions</p>
                        </div>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="danger-soft"
                          aria-label="Delete"
                          onPress={() => remove(ref(database, `referrals/${r.code}`))}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </Surface>
                    ))}
                  </div>
                </>
              )}
            </Card.Content>
          </Card>
        </Tabs.Panel>
      </Tabs>

      {/* Create Coupon Modal */}
      <AdminModal
        isOpen={isOfferModalOpen}
        onOpenChange={setIsOfferModalOpen}
        title="Create New Coupon"
        size="md"
        footer={
          <>
            <Button variant="tertiary" size="sm" onPress={() => setIsOfferModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" isDisabled={!code.trim() || !title.trim()} onPress={handleCreateOffer}>
              Create Coupon
            </Button>
          </>
        }
      >
        <AdminTextField
          label="Coupon Code"
          isRequired
          placeholder="e.g. SEMESTER50"
          value={code}
          onChange={(v) => setCode(v.toUpperCase())}
          inputClassName="font-mono font-bold uppercase"
        />
        <AdminTextField
          label="Offer Title"
          isRequired
          placeholder="e.g. Flat 50% Off Exam Prints"
          value={title}
          onChange={setTitle}
        />
        <AdminTextField
          label="Description"
          placeholder="Short description shown at checkout"
          value={description}
          onChange={setDescription}
        />
        <RadioGroup
          orientation="horizontal"
          value={discountType}
          onChange={(v: string) => setDiscountType(v as "PERCENTAGE" | "FLAT")}
          className="flex flex-col gap-2"
        >
          <span className="text-xs font-semibold text-foreground">Discount Type</span>
          <div className="flex flex-wrap gap-4">
            <AdminRadioOption value="PERCENTAGE">% Percentage</AdminRadioOption>
            <AdminRadioOption value="FLAT">₹ Flat Amount</AdminRadioOption>
          </div>
        </RadioGroup>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <AdminTextField
            label={discountType === "PERCENTAGE" ? "Discount %" : "Flat Discount (₹)"}
            type="number"
            min="1"
            max={discountType === "PERCENTAGE" ? "100" : "500"}
            value={discountValue}
            onChange={setDiscountValue}
          />
          <AdminTextField
            label="Min Order (₹)"
            type="number"
            step="0.5"
            min="0"
            value={minOrderRupees}
            onChange={setMinOrderRupees}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {discountType === "PERCENTAGE" && (
            <AdminTextField
              label="Max Discount Cap (₹)"
              type="number"
              step="1"
              min="1"
              value={maxDiscountRupees}
              onChange={setMaxDiscountRupees}
            />
          )}
          <AdminTextField
            label="Global Usage Limit"
            type="number"
            min="1"
            value={usageLimit}
            onChange={setUsageLimit}
          />
        </div>
      </AdminModal>

      {/* Create Referral Modal */}
      <AdminModal
        isOpen={isRefModalOpen}
        onOpenChange={setIsRefModalOpen}
        title="Generate Referral Code"
        size="sm"
        footer={
          <>
            <Button variant="tertiary" size="sm" onPress={() => setIsRefModalOpen(false)}>Cancel</Button>
            <Button variant="primary" size="sm" isDisabled={!refCode.trim()} onPress={handleCreateReferral}>
              Generate Code
            </Button>
          </>
        }
      >
        <AdminTextField
          label="Referral Code"
          isRequired
          placeholder="e.g. CAMPUS-AMBASSADOR"
          value={refCode}
          onChange={(v) => setRefCode(v.toUpperCase())}
          inputClassName="font-mono font-bold uppercase"
        />
        <AdminTextField
          label="Friend Discount (% Off First Print)"
          type="number"
          min="5"
          max="50"
          value={refDiscount}
          onChange={setRefDiscount}
        />
      </AdminModal>
    </div>
  );
}
