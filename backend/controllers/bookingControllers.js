import mongoose from 'mongoose';
import User from '../models/User.js';
import Route from '../models/Route.js';
import Stop from '../models/Stop.js';
import Shuttle, { hasAvailableSeat } from '../models/Shuttle.js';
import Booking from '../models/Booking.js';
import Transaction from '../models/Transaction.js';
import { calculateFare, calculateArrivalTimeAtStop, calculateTravelTime } from '../utils/fareAndTimeCalculator.js';

class BookingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const createBooking = async (req, res) => {
  const { sourceStopId, destinationStopId, routeId } = req.body ?? {};
  const { userId } = req.user;
  const { universityId } = req;

  if (
    ![sourceStopId, destinationStopId, routeId].every((id) => mongoose.isObjectIdOrHexString(id)) ||
    sourceStopId === destinationStopId
  ) {
    return res.status(400).json({ msg: "Invalid source, destination or route" });
  }

  try {
    const { fare, estimatedTime } = await mongoose.connection.transaction(async (session) => {
      const route = await Route.findOne({ _id: routeId, universityId }).session(session);
      if (!route) throw new BookingError(404, "Route not found");

      const stopIds = [...new Set([...route.stops.map(String), sourceStopId, destinationStopId])];
      const campusStopCount = await Stop.countDocuments({
        _id: { $in: stopIds },
        universityId,
      }).session(session);
      if (campusStopCount !== stopIds.length) throw new BookingError(404, "Route not found");

      const fare = calculateFare(route, sourceStopId, destinationStopId);
      if (fare === null) throw new BookingError(400, "Invalid stop order for selected route");

      const shuttle = await Shuttle.findOne({ currentRoute: route._id, universityId }).session(session);
      if (!shuttle) throw new BookingError(400, "No shuttle available on selected route");
      if (!hasAvailableSeat(shuttle)) {
        throw new BookingError(409, "No seats available on the selected shuttle");
      }

      const estimatedTime = calculateTravelTime(route, sourceStopId, destinationStopId);
      const rideStartTime = calculateArrivalTimeAtStop(route, sourceStopId);
      const rideEndTime = calculateArrivalTimeAtStop(route, destinationStopId);

      const nextOccupancy = { $add: [{ $ifNull: ["$occupancy", 0] }, 1] };
      const reservation = await Shuttle.updateOne(
        {
          _id: shuttle._id,
          currentRoute: route._id,
          universityId,
          active: true,
          $expr: { $lte: [nextOccupancy, "$capacity"] },
        },
        [{ $set: { occupancy: nextOccupancy } }],
        { session }
      );
      if (reservation.matchedCount === 0) {
        throw new BookingError(409, "No seats available on the selected shuttle");
      }

      const debit = await User.updateOne(
        { _id: userId, universityId, walletBalance: { $gte: fare } },
        { $inc: { walletBalance: -fare } },
        { session }
      );
      if (debit.matchedCount === 0) {
        throw new BookingError(400, "Insufficient wallet balance");
      }

      const [booking] = await Booking.create([{
        userId,
        shuttleId: shuttle._id,
        routeId: route._id,
        sourceStopId,
        destinationStopId,
        fare,
        rideStartTime,
        rideEndTime,
      }], { session });
      await Transaction.create([{
        userId,
        bookingId: booking._id,
        amount: fare,
        type: "debit",
        paymentMethod: "wallet",
        description: "Booking fare",
        status: "success",
      }], { session });

      return { fare, estimatedTime };
    });

    res.status(201).json({
      msg: "Ride booked successfully!",
      fare,
      estimatedTime: `${estimatedTime} mins`,
    });
  } catch (err) {
    if (err instanceof BookingError) {
      return res.status(err.status).json({ msg: err.message });
    }
    console.error("Booking Error:", err);
    res.status(500).json({ msg: "Booking failed." });
  }
};

const cancelBooking = async (req, res) => {
  const { bookingId } = req.body ?? {};
  const { userId } = req.user;
  const { universityId } = req;

  if (!mongoose.isObjectIdOrHexString(bookingId)) {
    return res.status(400).json({ msg: "Invalid booking ID" });
  }

  try {
    await mongoose.connection.transaction(async (session) => {
      const booking = await Booking.findOneAndUpdate(
        { _id: bookingId, userId, status: "upcoming" },
        { $set: { status: "cancelled" } },
        { session }
      );
      if (!booking) {
        const exists = await Booking.exists({ _id: bookingId, userId }).session(session);
        if (!exists) throw new BookingError(404, "Booking not found");
        throw new BookingError(400, "Only upcoming rides can be cancelled");
      }

      const release = await Shuttle.updateOne(
        { _id: booking.shuttleId, universityId, occupancy: { $gt: 0 } },
        { $inc: { occupancy: -1 } },
        { session }
      );
      if (release.matchedCount === 0) {
        throw new BookingError(409, "Could not release the seat for this booking");
      }

      const refund = await User.updateOne(
        { _id: userId, universityId },
        { $inc: { walletBalance: booking.fare } },
        { session }
      );
      if (refund.matchedCount === 0) throw new BookingError(404, "User not found");

      await Transaction.create([{
        userId,
        bookingId: booking._id,
        amount: booking.fare,
        type: "credit",
        paymentMethod: "wallet",
        description: "Booking cancellation refund",
        status: "success",
      }], { session });
    });

    res.json({ msg: "Booking cancelled successfully" });
  } catch (err) {
    if (err instanceof BookingError) {
      return res.status(err.status).json({ msg: err.message });
    }
    console.error("Error cancelling booking:", err);
    res.status(500).json({ msg: "Server Error" });
  }
};

function findBookings(filter, universityId) {
  const match = { universityId };
  return Booking.find(filter)
    .populate({ path: "shuttleId", select: "shuttleNumber", match })
    .populate({ path: "routeId", select: "name", match })
    .populate({ path: "sourceStopId", select: "name", match })
    .populate({ path: "destinationStopId", select: "name", match });
}

const getUserBookings = async (req, res) => {
  try {
    const bookings = await findBookings({ userId: req.user.userId }, req.universityId)
      .sort({ createdAt: -1 });
    res.json({ bookings });
  } catch (err) {
    console.error("Error fetching user bookings:", err);
    res.status(500).json({ msg: "Server Error" });
  }
};

const getAdminUserBookings = async (req, res) => {
  try {
    const { userId } = req.params;
    const { universityId } = req;
    if (!mongoose.isObjectIdOrHexString(userId)) {
      return res.status(400).json({ msg: "Invalid user ID" });
    }
    if (!(await User.exists({ _id: userId, universityId }))) {
      return res.status(404).json({ msg: "User not found" });
    }

    const bookings = await findBookings({ userId }, universityId).sort({ createdAt: -1 });
    res.json({ bookings });
  } catch (err) {
    console.error("Error fetching user bookings for admin:", err);
    res.status(500).json({ msg: "Server Error" });
  }
};

const getUpcomingBookings = async (req, res) => {
  try {
    const bookings = await findBookings({ userId: req.user.userId, status: "upcoming" }, req.universityId)
      .sort({ rideStartTime: 1 });
    res.json({ bookings });
  } catch (err) {
    console.error("Error fetching upcoming bookings:", err);
    res.status(500).json({ msg: "Server Error" });
  }
};

export const bookingControllers = {
  createBooking,
  cancelBooking,
  getUserBookings,
  getAdminUserBookings,
  getUpcomingBookings
};
