"use client";
import { Trash2 } from "lucide-react";
import ConfirmModal from "./ConfirmModal";

export default function DeleteTreatment({ onClose, onDelete, appointment }) {
  return (
    <ConfirmModal
      title={`Delete ${appointment.service || "appointment"}`}
      message={
        <>
          Are you sure you want to delete the{" "}
          <span className="font-semibold text-gray-900">{appointment.service || "entry"}</span>{" "}
          entry dated{" "}
          <span className="font-semibold text-gray-900">{appointment.appointment_date}</span>?
          This action cannot be undone.
        </>
      }
      confirmLabel="Delete entry"
      icon={Trash2}
      onConfirm={onDelete}
      onClose={onClose}
    />
  );
}
