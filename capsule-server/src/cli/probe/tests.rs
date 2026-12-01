use super::*;

#[test]
fn an_unspecified_listener_is_reached_on_loopback() {
    for (listen, reached) in [
        ("0.0.0.0:3000", "127.0.0.1:3000"),
        ("[::]:3000", "[::1]:3000"),
        ("192.0.2.1:80", "192.0.2.1:80"),
    ] {
        assert_eq!(
            target(listen.parse().expect("an address")).to_string(),
            reached
        );
    }
}

#[tokio::test]
async fn an_answer_other_than_200_is_not_live() {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("binds");
    let address = listener.local_addr().expect("bound");
    tokio::spawn(async move {
        let (mut peer, _) = listener.accept().await.expect("a connection");
        let mut request = [0_u8; 256];
        let _ = peer.read(&mut request).await;
        let _ = peer
            .write_all(b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n")
            .await;
    });
    let refused = live(address).await.expect_err("503 is not live");
    assert!(format!("{refused}").contains("503"), "{refused}");
}
