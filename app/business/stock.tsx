import { useCallback, useEffect, useState } from "react";

import { assessStockAttention } from "@/domain/operations/stock";
import type { StockItemRecord } from "@/domain/operations/types";
import { useBusiness } from "@/features/businesses/BusinessProvider";
import { listStockItems, saveStockItem } from "@/features/operations/api";
import { toDomainError } from "@/lib/errors";
import {
  Banner,
  Body,
  Button,
  Card,
  Loading,
  Screen,
  Stack,
  StatusPill,
  Subtitle,
  TextField,
  Title,
} from "@/ui/components";

/**
 * Stock tracking.
 *
 * app/home.tsx and its readiness "Stock" dimension show only a summary
 * (how many items are running low, or need setup); this is where an owner
 * goes to see and record every tracked item. Every attention level shown
 * here comes straight from src/domain/operations/stock.ts -- this file has
 * no rule of its own about what counts as low.
 *
 * No reorder quantity, no days-until-stockout: this slice has no
 * consumption-rate data to base one on honestly, so it is never shown here
 * either (see the domain module's own comment for why).
 */
export default function StockScreen() {
  const { facts } = useBusiness();
  const [items, setItems] = useState<StockItemRecord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!facts) return;
    setError(null);
    try {
      setItems(await listStockItems(facts.businessId));
    } catch (caught) {
      setError(toDomainError(caught).message);
    }
  }, [facts]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  async function handleSave(input: {
    itemName: string;
    expectedVersion: number;
    currentQuantity: number | null;
    minimumQuantity: number | null;
    supplierName: string | null;
    supplierLeadTimeDays: number | null;
  }): Promise<boolean> {
    if (!facts) return false;
    setSavingKey(input.itemName);
    setError(null);
    try {
      await saveStockItem({ businessId: facts.businessId, ...input });
      await load();
      return true;
    } catch (caught) {
      const domainError = toDomainError(caught);
      setError(domainError.message);
      if (domainError.code === "stale_state") await load();
      return false;
    } finally {
      setSavingKey(null);
    }
  }

  if (!facts) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  if (items === null) {
    return (
      <Screen scroll={false}>
        <Loading label="Loading your stock items..." />
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack gap={4}>
        <Title>Stock</Title>
        <Body>
          Record what you have on hand and the minimum you want to keep. The app tells you when
          an item is at or below that minimum -- it never guesses a reorder amount for you.
        </Body>
      </Stack>

      {error ? (
        <Banner tone="danger" title="Something went wrong">
          {error}
        </Banner>
      ) : null}

      {items.length === 0 ? (
        <Banner tone="info" title="Nothing tracked yet">
          Add your first stock item below.
        </Banner>
      ) : (
        items.map((item) => (
          <StockItemCard
            key={item.itemName}
            item={item}
            busy={savingKey === item.itemName}
            onSave={(fields) =>
              void handleSave({ itemName: item.itemName, expectedVersion: item.version, ...fields })
            }
          />
        ))
      )}

      <NewStockItemCard
        existingNames={items.map((item) => item.itemName)}
        busy={savingKey !== null}
        onAdd={(fields) => handleSave({ expectedVersion: 1, ...fields })}
      />
    </Screen>
  );
}

const LEVEL_LABEL = { unknown: "UNKNOWN", ok: "OK", low: "LOW" } as const;
const LEVEL_TONE = { unknown: "unknown", ok: "ready", low: "attention" } as const;

function numberFieldToText(value: number | null): string {
  return value === null ? "" : String(value);
}

function parseOptionalNumber(text: string): { value: number | null; valid: boolean } {
  const trimmed = text.trim();
  if (trimmed === "") return { value: null, valid: true };
  const parsed = Number(trimmed);
  return { value: parsed, valid: Number.isFinite(parsed) && parsed >= 0 };
}

function StockItemCard({
  item,
  busy,
  onSave,
}: {
  item: StockItemRecord;
  busy: boolean;
  onSave: (fields: {
    currentQuantity: number | null;
    minimumQuantity: number | null;
    supplierName: string | null;
    supplierLeadTimeDays: number | null;
  }) => void;
}) {
  const [currentText, setCurrentText] = useState(numberFieldToText(item.currentQuantity));
  const [minimumText, setMinimumText] = useState(numberFieldToText(item.minimumQuantity));
  const [supplierName, setSupplierName] = useState(item.supplierName ?? "");
  const [leadTimeText, setLeadTimeText] = useState(numberFieldToText(item.supplierLeadTimeDays));

  const current = parseOptionalNumber(currentText);
  const minimum = parseOptionalNumber(minimumText);
  const leadTime = parseOptionalNumber(leadTimeText);
  const valid = current.valid && minimum.valid && leadTime.valid;

  const assessment = assessStockAttention({
    currentQuantity: item.currentQuantity,
    minimumQuantity: item.minimumQuantity,
    supplierName: item.supplierName,
    supplierLeadTimeDays: item.supplierLeadTimeDays,
  });

  return (
    <Card>
      <Stack gap={8}>
        <Stack gap={4}>
          <Subtitle>{item.itemName}</Subtitle>
          <StatusPill label={LEVEL_LABEL[assessment.level]} tone={LEVEL_TONE[assessment.level]} />
        </Stack>

        <Body>{assessment.reason}</Body>

        <TextField
          label="Current quantity on hand"
          value={currentText}
          onChangeText={setCurrentText}
          keyboardType="number-pad"
          placeholder="e.g. 12"
          error={!current.valid ? "Please enter a valid, non-negative amount." : null}
        />
        <TextField
          label="Minimum you want to keep (or your expected need)"
          value={minimumText}
          onChangeText={setMinimumText}
          keyboardType="number-pad"
          placeholder="e.g. 10"
          error={!minimum.valid ? "Please enter a valid, non-negative amount." : null}
        />
        <TextField
          label="Supplier (optional)"
          value={supplierName}
          onChangeText={setSupplierName}
          placeholder="Optional"
        />
        <TextField
          label="Supplier lead time in days (optional)"
          value={leadTimeText}
          onChangeText={setLeadTimeText}
          keyboardType="number-pad"
          placeholder="Optional"
          hint="For your own reference. Not used to calculate anything."
          error={!leadTime.valid ? "Please enter a valid, non-negative number of days." : null}
        />

        <Button
          label="Save"
          busy={busy}
          disabled={!valid}
          onPress={() =>
            onSave({
              currentQuantity: current.value,
              minimumQuantity: minimum.value,
              supplierName: supplierName.trim() || null,
              supplierLeadTimeDays: leadTime.value === null ? null : Math.trunc(leadTime.value),
            })
          }
        />
      </Stack>
    </Card>
  );
}

function NewStockItemCard({
  existingNames,
  busy,
  onAdd,
}: {
  existingNames: string[];
  busy: boolean;
  onAdd: (fields: {
    itemName: string;
    currentQuantity: number | null;
    minimumQuantity: number | null;
    supplierName: string | null;
    supplierLeadTimeDays: number | null;
  }) => Promise<boolean>;
}) {
  const [itemName, setItemName] = useState("");
  const [currentText, setCurrentText] = useState("");
  const [minimumText, setMinimumText] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [leadTimeText, setLeadTimeText] = useState("");

  const current = parseOptionalNumber(currentText);
  const minimum = parseOptionalNumber(minimumText);
  const leadTime = parseOptionalNumber(leadTimeText);
  const trimmedName = itemName.trim();
  const isDuplicate = existingNames.includes(trimmedName);
  const valid = trimmedName.length > 0 && !isDuplicate && current.valid && minimum.valid && leadTime.valid;

  return (
    <Card>
      <Stack gap={8}>
        <Subtitle>Add a stock item</Subtitle>

        <TextField
          label="Item name"
          value={itemName}
          onChangeText={setItemName}
          placeholder="e.g. Cooking oil"
          error={isDuplicate ? "You're already tracking an item with this name." : null}
        />
        <TextField
          label="Current quantity on hand"
          value={currentText}
          onChangeText={setCurrentText}
          keyboardType="number-pad"
          placeholder="e.g. 12"
          error={!current.valid ? "Please enter a valid, non-negative amount." : null}
        />
        <TextField
          label="Minimum you want to keep (or your expected need)"
          value={minimumText}
          onChangeText={setMinimumText}
          keyboardType="number-pad"
          placeholder="e.g. 10"
          error={!minimum.valid ? "Please enter a valid, non-negative amount." : null}
        />
        <TextField
          label="Supplier (optional)"
          value={supplierName}
          onChangeText={setSupplierName}
          placeholder="Optional"
        />
        <TextField
          label="Supplier lead time in days (optional)"
          value={leadTimeText}
          onChangeText={setLeadTimeText}
          keyboardType="number-pad"
          placeholder="Optional"
          error={!leadTime.valid ? "Please enter a valid, non-negative number of days." : null}
        />

        <Button
          label="Add item"
          variant="secondary"
          busy={busy}
          disabled={!valid}
          onPress={() => {
            void onAdd({
              itemName: trimmedName,
              currentQuantity: current.value,
              minimumQuantity: minimum.value,
              supplierName: supplierName.trim() || null,
              supplierLeadTimeDays: leadTime.value === null ? null : Math.trunc(leadTime.value),
            }).then((ok) => {
              if (!ok) return;
              setItemName("");
              setCurrentText("");
              setMinimumText("");
              setSupplierName("");
              setLeadTimeText("");
            });
          }}
        />
      </Stack>
    </Card>
  );
}
