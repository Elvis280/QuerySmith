using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using QuerySmith.Api.Models;
using QuerySmith.Api.Services;

namespace QuerySmith.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public sealed class AuthController : ControllerBase
{
    private readonly UserStoreService _userStore;
    private readonly ILogger<AuthController> _logger;

    public AuthController(UserStoreService userStore, ILogger<AuthController> logger)
    {
        _userStore = userStore;
        _logger = logger;
    }

    [EnableRateLimiting("auth")]
    [HttpPost("register")]
    public async Task<ActionResult<AuthResponse>> Register(
        [FromBody] RegisterRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var user = await _userStore.RegisterAsync(
                request.Name,
                request.Email,
                request.Password,
                cancellationToken);

            var token = _userStore.CreateToken(user);
            return Ok(new AuthResponse(token, ToDto(user)));
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (InvalidOperationException ex)
        {
            return Conflict(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Registration failed.");
            return StatusCode(500, new { error = "Registration failed. Please try again later." });
        }
    }

    [EnableRateLimiting("auth")]
    [HttpPost("login")]
    public async Task<ActionResult<AuthResponse>> Login(
        [FromBody] LoginRequest request,
        CancellationToken cancellationToken)
    {
        try
        {
            var user = await _userStore.LoginAsync(request.Email, request.Password, cancellationToken);
            var token = _userStore.CreateToken(user);
            return Ok(new AuthResponse(token, ToDto(user)));
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (UnauthorizedAccessException ex)
        {
            return Unauthorized(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Login failed.");
            return StatusCode(500, new { error = "Login failed. Please try again later." });
        }
    }

    [EnableRateLimiting("auth")]
    [HttpPost("test-user")]
    public async Task<ActionResult<AuthResponse>> LoginTestUser(CancellationToken cancellationToken)
    {
        try
        {
            var user = await _userStore.GetOrCreateTestUserAsync(cancellationToken);
            var token = _userStore.CreateToken(user);
            return Ok(new AuthResponse(token, ToDto(user)));
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Test user login failed.");
            return StatusCode(500, new { error = "Test user login failed. Please try again later." });
        }
    }

    [HttpGet("me")]
    public ActionResult<UserProfileDto> Me()
    {
        var user = _userStore.ValidateBearerToken(Request.Headers.Authorization);
        if (user is null)
            return Unauthorized(new { error = "Not authenticated." });

        return Ok(ToDto(user));
    }

    [HttpPut("profile")]
    public async Task<ActionResult<AuthResponse>> UpdateProfile(
        [FromBody] UpdateProfileRequest request,
        CancellationToken cancellationToken)
    {
        var currentUser = _userStore.ValidateBearerToken(Request.Headers.Authorization);
        if (currentUser is null)
            return Unauthorized(new { error = "Not authenticated." });

        try
        {
            var updated = await _userStore.UpdateProfileAsync(
                currentUser.Id,
                request.Name,
                request.AvatarUrl,
                cancellationToken);
            var token = _userStore.CreateToken(updated);
            return Ok(new AuthResponse(token, ToDto(updated)));
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Profile update failed.");
            return StatusCode(500, new { error = "Profile update failed. Please try again later." });
        }
    }

    private static UserProfileDto ToDto(AuthenticatedUser user) =>
        new(user.Id.ToString("D"), user.Name, user.Email, user.IsTestUser, user.CreatedAt, user.AvatarUrl);
}
