# @elizaos/plugin-anthropic

Anthropic Claude integration plugin for ElizaOS.

## Description

This plugin provides seamless integration with Anthropic's Claude models for text generation within the ElizaOS ecosystem.

## Installation

```bash
bun install @elizaos/plugin-anthropic
```

## Usage

Add the plugin to your character configuration:

```json
"plugins": ["@elizaos-plugins/plugin-anthropic"]
```

## Configuration

The plugin requires these environment variables (can be set in .env file or character settings):

```json
"settings": {
  "ANTHROPIC_API_KEY": "your_anthropic_api_key",
  "ANTHROPIC_SMALL_MODEL": "claude-3-5-haiku-latest",
  "ANTHROPIC_LARGE_MODEL": "claude-3-5-sonnet-latest"
}
```

Or in `.env` file:

```
ANTHROPIC_API_KEY=your_anthropic_api_key
# Optional overrides:
ANTHROPIC_SMALL_MODEL=claude-3-5-haiku-latest
ANTHROPIC_LARGE_MODEL=claude-3-5-sonnet-latest
```

### Configuration Options

- `ANTHROPIC_API_KEY` (required): Your Anthropic API credentials
- `ANTHROPIC_SMALL_MODEL`: Defaults to Claude 3 Haiku ("claude-3-5-haiku-latest")
- `ANTHROPIC_LARGE_MODEL`: Defaults to Claude 3 Sonnet ("claude-3-5-sonnet-latest")

The plugin provides two model classes:

- `TEXT_SMALL`: Optimized for fast, cost-effective responses
- `TEXT_LARGE`: For more complex tasks requiring deeper reasoning

## Features

- Multiple model support (Claude 3 Haiku, Claude 3.5 Sonnet, etc.)
- Text generation (small and large models)
- Structured output generation
- Automatic model selection based on context

### Error Handling and Reliability

The plugin includes robust error handling to ensure your Eliza server remains stable even when Anthropic's services experience issues:

- **Automatic Retry Logic**: Implements exponential backoff for transient errors
- **Graceful Degradation**: Returns user-friendly error messages instead of crashing
- **Overload Protection**: Specifically handles HTTP 529 (overloaded) errors
- **Configurable Retries**: Default 5 retries with exponential backoff up to 30 seconds

### Supported Error Scenarios

The plugin gracefully handles:
- API overload (HTTP 529)
- Rate limiting (HTTP 429)
- Authentication failures (HTTP 401)
- Server errors (HTTP 5xx)
- Network timeouts
- Invalid responses

## Environment Variables
