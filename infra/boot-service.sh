# Sourced by the deploy scripts. Runs a server from a systemd unit on the Sprite's disk.
#
# A Sprite service registered with a command loses that command when the Sprite goes cold, which
# Fly may do to a sleeping Sprite, and the site then stays down. Files survive, so systemd starts
# the server on every boot and the Sprite service is only the address that leads to its port.
#
#   install_boot_service <unit> <user> <workdir> <node> <server file> < env.json
install_boot_service() {
  local unit=$1 user=$2 dir=$3 node_bin=$4 file=$5
  # Settings include shared secrets: they travel on stdin, and only root can read the file.
  node -e '
    let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
      for (const [k, v] of Object.entries(JSON.parse(s))) {
        if (/[\r\n]/.test(v)) throw new Error(`${k} contains a line break`);
        console.log(`${k}="${String(v).replace(/[\\"$`]/g, "\\$&")}"`);
      }
    });' | fly sprites exec "${T[@]}" --stdin -- sudo sh -c "
      set -e; umask 077; mkdir -p /etc/tovu; cat > /etc/tovu/$unit.env
      cat > /etc/systemd/system/$unit.service <<UNIT
[Unit]
Description=$unit
After=network.target

[Service]
User=$user
WorkingDirectory=$dir
EnvironmentFile=/etc/tovu/$unit.env
ExecStart=$node_bin $file
Restart=always
RestartSec=1

[Install]
WantedBy=multi-user.target
UNIT
      chmod 644 /etc/systemd/system/$unit.service
      systemctl daemon-reload; systemctl enable --quiet $unit; sync"
  # Registering first stops a server that an earlier version of this script left on the port.
  echo '{"endpoint":{"port":8080,"protocol":"http"},"desired_state":"running","restart":"always","description":"'"$unit"', started by systemd"}' |
    fly sprites services register "${T[@]}" http -f -
  fly sprites exec "${T[@]}" --no-port-forward -- sudo systemctl restart "$unit"
}
