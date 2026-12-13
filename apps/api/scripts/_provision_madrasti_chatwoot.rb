# Isolated Madrasti Chatwoot account only. Never mutate other accounts.
email = "chatwoot-admin@madrasti.online"
account_name = "Madrasti"
bot_name = "Madrasti Agent"
outgoing = "https://madrasti.online/api/v1/webhooks/chatwoot"

acc = Account.find_by(name: account_name)
created_account = acc.nil?
acc ||= Account.create!(name: account_name)

user = User.find_by(email: email)
created_user = user.nil?
if created_user
  pwd = SecureRandom.hex(16) + "Aa!"
  user = User.new(
    email: email,
    name: "Madrasti Admin",
    password: pwd,
    password_confirmation: pwd
  )
  user.skip_confirmation! if user.respond_to?(:skip_confirmation!)
  user.save!
end

au = AccountUser.find_by(account_id: acc.id, user_id: user.id)
if au.nil?
  AccountUser.create!(account: acc, user: user, role: :administrator)
end

token = user.access_token&.token
if token.blank?
  at = user.create_access_token
  token = at.token
end

bot = AgentBot.find_by(name: bot_name)
created_bot = bot.nil?
bot ||= AgentBot.create!(name: bot_name, outgoing_url: outgoing)
bot.update!(outgoing_url: outgoing) if bot.outgoing_url != outgoing
bot_token = bot.access_token&.token || bot.create_access_token.token

inbox = Inbox.find_by(account_id: acc.id, name: "Madrasti Website")
created_inbox = inbox.nil?
if created_inbox
  channel = Channel::WebWidget.create!(
    account_id: acc.id,
    website_url: "https://madrasti.online",
    widget_color: "#0f766e"
  )
  inbox = Inbox.create!(account_id: acc.id, name: "Madrasti Website", channel: channel)
end

AgentBotInbox.find_or_create_by!(inbox_id: inbox.id, agent_bot_id: bot.id)

widget_token = inbox.channel.try(:website_token)

payload = {
  ok: true,
  created_account: created_account,
  created_user: created_user,
  created_bot: created_bot,
  created_inbox: created_inbox,
  account_id: acc.id,
  inbox_id: inbox.id,
  website_token: widget_token,
  api_token: token,
  bot_token: bot_token,
  outgoing_url: bot.outgoing_url
}.to_json
File.write("/tmp/madrasti_cw_out.json", payload)
