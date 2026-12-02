import mongoose from 'mongoose';

export const isNonNegativeSafeInteger = (value) => Number.isSafeInteger(value) && value >= 0;

export const hasAvailableSeat = ({ active, capacity, occupancy }) => {
  const occupiedSeats = occupancy ?? 0;
  return active && isNonNegativeSafeInteger(capacity) && isNonNegativeSafeInteger(occupiedSeats) && occupiedSeats < capacity;
};

const ShuttleSchema = new mongoose.Schema({
  shuttleNumber: { type: String, required: true, unique: true },
  capacity: { type: Number, required: true, min: 1, validate: isNonNegativeSafeInteger },
  currentRoute: { type: mongoose.Schema.Types.ObjectId, ref: 'Route' },
  active: { type: Boolean, default: true },
  currentLocation: { type: String }, // Can extend to GPS later
  occupancy: { type: Number, required: true, default: 0, validate: isNonNegativeSafeInteger },
  universityId: { type: mongoose.Schema.Types.ObjectId, ref: 'University', required: true }
});

export default mongoose.model('Shuttle', ShuttleSchema);
