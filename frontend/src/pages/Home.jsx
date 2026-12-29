import { Box, Button, Container, Typography } from "@mui/material";
import { useContext } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";

const Home = () => {
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);

  return (
    <>
      <Box
        sx={{
          position: "absolute",
          top: 63,
          left: 0,
          width: "100vw",
          height: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          backdropFilter: "blur(5px)",
          color: "#fff",
          overflow: "hidden",
        }}
      >
        {" "}
        <Container maxWidth="md">
          <Typography variant="h2" fontWeight="bold" color="#333" gutterBottom>
            Campus Transit Booking System
          </Typography>
          <Typography variant="h6" color="#333" paragraph>
            Book, manage, and track your campus shuttle with ease and
            convenience.
          </Typography>

          {user ? (
            <Button
              variant="contained"
              sx={{
                backgroundColor: "#ff9800",
                "&:hover": { backgroundColor: "#e68900" },
                fontSize: "1.2rem",
                px: 4,
                py: 1,
                mt: 2,
              }}
              onClick={() =>
                navigate(user.role === "admin" ? "/admin/users" : "/booking")
              }
            >
              {user.role === "admin"
                ? "Go to Admin Dashboard"
                : "Book a Shuttle"}
            </Button>
          ) : (
            <Box mt={2}>
              <Button
                variant="contained"
                sx={{
                  backgroundColor: "#4caf50",
                  "&:hover": { backgroundColor: "#388e3c" },
                  fontSize: "1.1rem",
                  px: 3,
                  py: 1,
                  mr: 2,
                }}
                onClick={() => navigate("/login")}
              >
                Login
              </Button>
              <Button
                variant="contained"
                sx={{
                  backgroundColor: "#1976d2",
                  "&:hover": { backgroundColor: "#115293" },
                  fontSize: "1.1rem",
                  px: 3,
                  py: 1,
                  mr: 2,
                }}
                onClick={() => navigate("/register")}
              >
                Register
              </Button>
            </Box>
          )}
        </Container>
      </Box>
    </>
  );
};

export default Home;
