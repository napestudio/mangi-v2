-- CreateTable
CREATE TABLE "SyncChange" (
    "seq" BIGSERIAL NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "tableName" TEXT NOT NULL,
    "rowId" TEXT NOT NULL,
    "op" CHAR(1) NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyncChange_pkey" PRIMARY KEY ("seq")
);

-- CreateIndex
CREATE INDEX "SyncChange_restaurantId_seq_idx" ON "SyncChange"("restaurantId", "seq");

-- CreateIndex
CREATE INDEX "SyncChange_changedAt_idx" ON "SyncChange"("changedAt");

